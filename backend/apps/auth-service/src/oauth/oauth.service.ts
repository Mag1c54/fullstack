import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'node:crypto';
import * as oauth from 'openid-client';
import { Repository } from 'typeorm';
import { RedisService } from '@app/common/redis/redis.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { User } from '../users/user.entity.js';
import { UsersService } from '../users/users.service.js';
import {
  OAUTH_CODE_PREFIX,
  OAUTH_PROVIDERS,
  OAUTH_STATE_PREFIX,
  type OAuthProvider,
  type OAuthStateRecord,
} from './oauth.constants.js';
import { OAuthAccount } from './oauth-account.entity.js';
import { OAuthProviderService } from './oauth-provider.service.js';

@Injectable()
export class OAuthService {
  private readonly logger = new Logger('OAuth');

  constructor(
    @InjectRepository(OAuthAccount)
    private readonly accountsRepository: Repository<OAuthAccount>,
    private readonly providerService: OAuthProviderService,
    private readonly usersService: UsersService,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
  ) {}

  private get frontendUrl(): string {
    return this.configService
      .getOrThrow<string>('oauth.frontendUrl')
      .replace(/\/+$/, '');
  }

  listProviders(): Array<{ provider: OAuthProvider; enabled: boolean }> {
    return OAUTH_PROVIDERS.map((provider) => ({
      provider,
      enabled: this.providerService.isEnabled(provider),
    }));
  }

  private assertProvider(value: string): OAuthProvider {
    if (!OAUTH_PROVIDERS.includes(value as OAuthProvider)) {
      throw new NotFoundException(`OAuth provider ${value} is not supported`);
    }
    return value as OAuthProvider;
  }

  async start(providerValue: string, linkUserId?: number): Promise<string> {
    const provider = this.assertProvider(providerValue);
    if (!this.providerService.isEnabled(provider)) {
      throw new BadRequestException(
        `OAuth provider ${provider} is not configured`,
      );
    }
    const state = oauth.randomState();
    const codeVerifier =
      provider === 'google' ? oauth.randomPKCECodeVerifier() : undefined;
    const nonce = provider === 'google' ? oauth.randomNonce() : undefined;
    const record: OAuthStateRecord = {
      provider,
      codeVerifier,
      nonce,
      ...(linkUserId !== undefined ? { linkUserId } : {}),
    };
    await this.redisService.set(
      `${OAUTH_STATE_PREFIX}${state}`,
      record,
      this.configService.getOrThrow<number>('oauth.stateTtlSeconds'),
    );
    return this.providerService.buildAuthorizationUrl(provider, {
      state,
      codeVerifier,
      nonce,
    });
  }

  private errorRedirect(code: string, linkFlow = false): string {
    const target = linkFlow ? '/profile' : '/login';
    return `${this.frontendUrl}${target}?oauthError=${encodeURIComponent(code)}`;
  }

  invalidStateRedirect(): string {
    return this.errorRedirect('invalid_state');
  }

  async handleCallback(
    providerValue: string,
    query: Record<string, string | undefined>,
  ): Promise<string> {
    const provider = this.assertProvider(providerValue);
    if (query.error) {
      return this.errorRedirect(query.error);
    }
    const state = query.state;
    const code = query.code;
    if (!state || !code) {
      return this.errorRedirect('missing_params');
    }

    const stateKey = `${OAUTH_STATE_PREFIX}${state}`;
    // Atomic consume prevents replaying the same state concurrently.
    const stateRecord =
      await this.redisService.consume<OAuthStateRecord>(stateKey);
    if (!stateRecord || stateRecord.provider !== provider) {
      return this.errorRedirect('invalid_state');
    }
    const linkFlow = stateRecord.linkUserId !== undefined;

    try {
      const callbackUrl = new URL(
        this.configService.getOrThrow<string>(`oauth.${provider}.redirectUri`),
      );
      callbackUrl.searchParams.set('code', code);
      callbackUrl.searchParams.set('state', state);
      const profile = await this.providerService.exchangeCode(provider, {
        code,
        callbackUrl: callbackUrl.toString(),
        codeVerifier: stateRecord.codeVerifier,
        nonce: stateRecord.nonce,
      });

      if (linkFlow) {
        const user = await this.usersService.findById(stateRecord.linkUserId!);
        if (!user || !user.isActive) {
          return this.errorRedirect('account_disabled', true);
        }
        const linked = await this.linkAccount(user, provider, profile);
        if (!linked) {
          return this.errorRedirect('oauth_already_linked', true);
        }
        await this.auditService.log({
          action: 'auth.oauth.linked',
          actorId: user.id,
          entityType: 'user',
          entityId: user.id,
          metadata: { provider },
        });
        return `${this.frontendUrl}/profile?oauthLinked=${encodeURIComponent(provider)}`;
      }

      const user = await this.resolveUser(provider, profile);
      if (!user.isActive) {
        return this.errorRedirect('account_disabled');
      }

      const appCode = randomBytes(24).toString('hex');
      await this.redisService.set(
        `${OAUTH_CODE_PREFIX}${appCode}`,
        { userId: user.id, provider },
        this.configService.getOrThrow<number>('oauth.codeTtlSeconds'),
      );
      await this.auditService.log({
        action: 'auth.oauth.login',
        actorId: user.id,
        entityType: 'user',
        entityId: user.id,
        metadata: { provider },
      });
      return `${this.frontendUrl}/oauth/callback?code=${encodeURIComponent(appCode)}&provider=${encodeURIComponent(provider)}`;
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: 'auth.oauth.callback_failed',
          provider,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      if (
        error instanceof UnauthorizedException &&
        error.message === 'This account is disabled'
      ) {
        return this.errorRedirect('account_disabled', linkFlow);
      }
      if (
        error instanceof BadRequestException &&
        error.message.includes('link the provider')
      ) {
        return this.errorRedirect('account_exists_link_required', linkFlow);
      }
      return this.errorRedirect('provider_error', linkFlow);
    }
  }

  async exchange(providerValue: string, code: string): Promise<User> {
    const provider = this.assertProvider(providerValue);
    const key = `${OAUTH_CODE_PREFIX}${code}`;
    // Atomic consume: an authorization code can only be exchanged once.
    const record = await this.redisService.consume<{
      userId: number;
      provider: OAuthProvider;
    }>(key);
    if (!record || record.provider !== provider) {
      throw new UnauthorizedException('The OAuth code is invalid or expired');
    }
    const user = await this.usersService.findById(record.userId);
    if (!user) {
      throw new UnauthorizedException('The user no longer exists');
    }
    if (!user.isActive) {
      throw new UnauthorizedException('This account is disabled');
    }
    return user;
  }

  async listAccounts(userId: number): Promise<
    Array<{
      provider: string;
      email: string | null;
      createdAt: Date;
    }>
  > {
    const accounts = await this.accountsRepository.find({
      where: { userId },
      order: { createdAt: 'ASC' },
    });
    return accounts.map((account) => ({
      provider: account.provider,
      email: account.email,
      createdAt: account.createdAt,
    }));
  }

  async unlink(
    userId: number,
    providerValue: string,
  ): Promise<{ success: true }> {
    const provider = this.assertProvider(providerValue);
    const lockKey = `oauth:unlink:${userId}`;
    const locked = await this.redisService.setNx(lockKey, '1', 10);
    if (!locked) {
      throw new ConflictException('Another account change is in progress');
    }
    try {
      const accounts = await this.accountsRepository.find({
        where: { userId },
      });
      const account = accounts.find((item) => item.provider === provider);
      if (!account) {
        throw new NotFoundException(`OAuth account ${provider} is not linked`);
      }
      const user = await this.usersService.findByIdOrFail(userId);
      if (accounts.length === 1 && !user.passwordSet) {
        throw new ConflictException('Cannot unlink the last sign-in method');
      }
      await this.accountsRepository.remove(account);
      await this.auditService.log({
        action: 'auth.oauth.unlinked',
        actorId: userId,
        entityType: 'user',
        entityId: userId,
        metadata: { provider },
      });
      return { success: true };
    } finally {
      await this.redisService.del(lockKey);
    }
  }

  private async linkAccount(
    user: User,
    provider: OAuthProvider,
    profile: {
      providerAccountId: string;
      email: string | null;
      emailVerified: boolean;
      name: string;
    },
  ): Promise<boolean> {
    const existingByProvider = await this.accountsRepository.findOne({
      where: { provider, providerAccountId: profile.providerAccountId },
    });
    if (existingByProvider) {
      return existingByProvider.userId === user.id;
    }
    const existingForUser = await this.accountsRepository.findOne({
      where: { userId: user.id, provider },
    });
    if (existingForUser) {
      return false;
    }
    try {
      await this.accountsRepository.save(
        this.accountsRepository.create({
          userId: user.id,
          provider,
          providerAccountId: profile.providerAccountId,
          email: profile.email,
        }),
      );
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: string }).code === '23505'
      ) {
        return false;
      }
      throw error;
    }
    return true;
  }

  private async resolveUser(
    provider: OAuthProvider,
    profile: {
      providerAccountId: string;
      email: string | null;
      emailVerified: boolean;
      name: string;
    },
  ): Promise<User> {
    const existingAccount = await this.accountsRepository.findOne({
      where: { provider, providerAccountId: profile.providerAccountId },
    });
    if (existingAccount) {
      return this.usersService.findByIdOrFail(existingAccount.userId);
    }

    if (!profile.email) {
      throw new BadRequestException('OAuth provider did not return an email');
    }

    let user = await this.usersService.findByEmail(profile.email);
    if (user) {
      if (!user.isActive) {
        await this.auditService.log({
          action: 'auth.oauth.login.blocked_inactive',
          actorId: user.id,
          entityType: 'user',
          entityId: user.id,
          metadata: { provider },
        });
        throw new UnauthorizedException('This account is disabled');
      }
      if (!profile.emailVerified) {
        // Never auto-link an existing local account from an unverified email.
        throw new BadRequestException(
          'An account with this email already exists. Sign in and link the provider from your profile.',
        );
      }
    } else {
      const randomPassword = `${randomBytes(24).toString('hex')}Aa1`;
      user = await this.usersService.create({
        name: profile.name.slice(0, 100) || profile.email.split('@')[0],
        email: profile.email,
        password: randomPassword,
        passwordSet: false,
      });
    }

    const linked = await this.linkAccount(user, provider, profile);
    if (!linked) {
      throw new ConflictException('This OAuth account is already linked');
    }
    await this.auditService.log({
      action: 'auth.oauth.account_linked',
      actorId: user.id,
      entityType: 'user',
      entityId: user.id,
      metadata: { provider },
    });
    return user;
  }
}
