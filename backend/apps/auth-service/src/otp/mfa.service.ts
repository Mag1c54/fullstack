import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { generate, generateSecret, generateURI, verify } from 'otplib';
import QRCode from 'qrcode';
import { Repository } from 'typeorm';
import { PasswordService } from '@app/common/common/security/password.service.js';
import { RedisService } from '@app/common/redis/redis.service.js';
import { AuditService } from '../audit/audit.service.js';
import { UsersService } from '../users/users.service.js';
import {
  MFA_CHALLENGE_ATTEMPTS_PREFIX,
  MFA_CHALLENGE_PREFIX,
  MFA_MAX_CHALLENGE_ATTEMPTS,
} from './otp.constants.js';
import { UserMfa } from './user-mfa.entity.js';

@Injectable()
export class MfaService {
  constructor(
    @InjectRepository(UserMfa)
    private readonly mfaRepository: Repository<UserMfa>,
    private readonly usersService: UsersService,
    private readonly passwordService: PasswordService,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
  ) {}

  async getStatus(userId: number): Promise<{ enabled: boolean }> {
    const mfa = await this.mfaRepository.findOne({ where: { userId } });
    return { enabled: Boolean(mfa?.enabled) };
  }

  async isEnabled(userId: number): Promise<boolean> {
    const mfa = await this.mfaRepository.findOne({ where: { userId } });
    return Boolean(mfa?.enabled);
  }

  async setup(
    userId: number,
    email: string,
  ): Promise<{ secret: string; otpauthUrl: string; qrCodeDataUrl: string }> {
    const existing = await this.mfaRepository.findOne({ where: { userId } });
    if (existing?.enabled) {
      throw new ConflictException('MFA is already enabled');
    }

    const secret = generateSecret();
    const issuer = this.configService.getOrThrow<string>('otp.totpIssuer');
    const otpauthUrl = generateURI({ issuer, label: email, secret });
    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl);

    if (existing) {
      existing.secretEncrypted = this.encrypt(secret);
      existing.enabled = false;
      existing.backupCodeHashes = [];
      await this.mfaRepository.save(existing);
    } else {
      await this.mfaRepository.save(
        this.mfaRepository.create({
          userId,
          secretEncrypted: this.encrypt(secret),
          enabled: false,
          backupCodeHashes: [],
        }),
      );
    }

    await this.auditService.log({
      action: 'auth.mfa.setup',
      actorId: userId,
      entityType: 'user',
      entityId: userId,
    });
    return { secret, otpauthUrl, qrCodeDataUrl };
  }

  async enable(
    userId: number,
    code: string,
  ): Promise<{ enabled: true; backupCodes: string[] }> {
    const mfa = await this.mfaRepository.findOne({ where: { userId } });
    if (!mfa) {
      throw new BadRequestException('Start MFA setup first');
    }
    if (mfa.enabled) {
      throw new ConflictException('MFA is already enabled');
    }
    const secret = this.decrypt(mfa.secretEncrypted);
    const valid = await this.verifyTotp(secret, code);
    if (!valid) {
      throw new BadRequestException('Invalid authentication code');
    }

    const backupCodes = Array.from({ length: 8 }, () =>
      randomBytes(6).toString('hex').toUpperCase(),
    );
    mfa.enabled = true;
    mfa.backupCodeHashes = backupCodes.map((item) => this.hashBackupCode(item));
    await this.mfaRepository.save(mfa);

    await this.auditService.log({
      action: 'auth.mfa.enabled',
      actorId: userId,
      entityType: 'user',
      entityId: userId,
    });
    return { enabled: true, backupCodes };
  }

  async disable(
    userId: number,
    password: string | undefined,
    code: string,
  ): Promise<{ success: true }> {
    const user = await this.usersService.findByIdWithPassword(userId);
    if (!user) {
      throw new UnauthorizedException('Authentication is required');
    }
    const mfa = await this.mfaRepository.findOne({ where: { userId } });
    if (!mfa?.enabled) {
      throw new BadRequestException('MFA is not enabled');
    }
    // OAuth-only accounts have no local password; the second factor is the
    // only credential they can present.
    if (user.passwordSet) {
      if (!password) {
        throw new UnauthorizedException('Invalid password');
      }
      const passwordMatches = await this.passwordService.verify(
        password,
        user.passwordHash,
      );
      if (!passwordMatches) {
        throw new UnauthorizedException('Invalid password');
      }
    }
    const valid = await this.verifySecondFactor(mfa, code);
    if (!valid) {
      throw new BadRequestException('Invalid authentication code');
    }
    await this.mfaRepository.remove(mfa);
    await this.auditService.log({
      action: 'auth.mfa.disabled',
      actorId: userId,
      entityType: 'user',
      entityId: userId,
    });
    return { success: true };
  }

  async createChallenge(userId: number): Promise<string> {
    const token = randomBytes(32).toString('hex');
    const ttl = this.configService.getOrThrow<number>(
      'otp.challengeTtlSeconds',
    );
    await this.redisService.set(
      `${MFA_CHALLENGE_PREFIX}${this.hashChallenge(token)}`,
      { userId },
      ttl,
    );
    return token;
  }

  async verifyChallenge(token: string, code: string): Promise<number> {
    const tokenHash = this.hashChallenge(token);
    const challengeKey = `${MFA_CHALLENGE_PREFIX}${tokenHash}`;
    const attemptsKey = `${MFA_CHALLENGE_ATTEMPTS_PREFIX}${tokenHash}`;
    const record = await this.redisService.get<{ userId: number }>(
      challengeKey,
    );
    if (!record) {
      throw new UnauthorizedException(
        'The MFA challenge is invalid or expired',
      );
    }
    const mfa = await this.mfaRepository.findOne({
      where: { userId: record.userId },
    });
    if (!mfa?.enabled) {
      await this.redisService.del(challengeKey);
      throw new UnauthorizedException('MFA is not enabled for this account');
    }
    const valid = await this.verifySecondFactor(mfa, code);
    if (!valid) {
      const attempts = await this.redisService.incrementWithTtl(
        attemptsKey,
        this.configService.getOrThrow<number>('otp.challengeTtlSeconds'),
      );
      if (attempts >= MFA_MAX_CHALLENGE_ATTEMPTS) {
        await this.redisService.del(challengeKey, attemptsKey);
      }
      throw new UnauthorizedException('Invalid authentication code');
    }
    // Atomic consume: a challenge can only be exchanged for tokens once.
    const consumed = await this.redisService.consume<{ userId: number }>(
      challengeKey,
    );
    if (!consumed) {
      throw new UnauthorizedException(
        'The MFA challenge is invalid or expired',
      );
    }
    await this.redisService.del(attemptsKey);
    await this.auditService.log({
      action: 'auth.mfa.verified',
      actorId: record.userId,
      entityType: 'user',
      entityId: record.userId,
    });
    return record.userId;
  }

  private async verifySecondFactor(
    mfa: UserMfa,
    code: string,
  ): Promise<boolean> {
    const normalized = code.trim().toUpperCase();
    const totpValid = await this.verifyTotp(
      this.decrypt(mfa.secretEncrypted),
      normalized,
    );
    if (totpValid) {
      return true;
    }
    if (mfa.backupCodeHashes.length === 0) {
      return false;
    }
    const providedHash = this.hashBackupCode(normalized);
    // Lock the row so a backup code cannot be consumed twice concurrently.
    return this.mfaRepository.manager.transaction(async (manager) => {
      const locked = await manager.findOne(UserMfa, {
        where: { id: mfa.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!locked?.enabled) {
        return false;
      }
      const index = locked.backupCodeHashes.findIndex((hash) => {
        const candidate = Buffer.from(hash, 'hex');
        const provided = Buffer.from(providedHash, 'hex');
        return (
          candidate.length === provided.length &&
          timingSafeEqual(candidate, provided)
        );
      });
      if (index === -1) {
        return false;
      }
      locked.backupCodeHashes.splice(index, 1);
      await manager.save(locked);
      return true;
    });
  }

  private async verifyTotp(secret: string, token: string): Promise<boolean> {
    if (!/^\d{6}$/.test(token)) {
      return false;
    }
    try {
      const result = await verify({
        secret,
        token,
        epochTolerance: 30,
      });
      return result.valid;
    } catch {
      return false;
    }
  }

  private hashChallenge(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private hashBackupCode(code: string): string {
    return createHmac(
      'sha256',
      this.configService.getOrThrow<string>('otp.mfaEncryptionKey'),
    )
      .update(code)
      .digest('hex');
  }

  private deriveKey(): Buffer {
    return createHash('sha256')
      .update(this.configService.getOrThrow<string>('otp.mfaEncryptionKey'))
      .digest();
  }

  private encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.deriveKey(), iv);
    const encrypted = Buffer.concat([
      cipher.update(plain, 'utf8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
  }

  private decrypt(payload: string): string {
    const [ivPart, tagPart, dataPart] = payload.split('.');
    if (!ivPart || !tagPart || !dataPart) {
      throw new Error('Invalid encrypted MFA secret');
    }
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.deriveKey(),
      Buffer.from(ivPart, 'base64'),
      { authTagLength: 16 },
    );
    decipher.setAuthTag(Buffer.from(tagPart, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(dataPart, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  }

  // Exposed for tests and diagnostics; never called in request paths.
  protected async currentTotp(secret: string): Promise<string> {
    return generate({ secret });
  }
}
