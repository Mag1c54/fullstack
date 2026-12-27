import type { ConfigService } from '@nestjs/config';
import type { Repository } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RedisService } from '@app/common/redis/redis.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { User } from '../users/user.entity.js';
import { UserRole } from '../users/user-role.enum.js';
import type { UsersService } from '../users/users.service.js';
import { OAUTH_CODE_PREFIX, OAUTH_STATE_PREFIX } from './oauth.constants.js';
import type { OAuthAccount } from './oauth-account.entity.js';
import type { OAuthProviderService } from './oauth-provider.service.js';
import { OAuthService } from './oauth.service.js';

const configValues: Record<string, unknown> = {
  'oauth.frontendUrl': 'http://localhost:5173/',
  'oauth.stateTtlSeconds': 300,
  'oauth.codeTtlSeconds': 120,
  'oauth.google.redirectUri':
    'http://localhost:3010/api/v1/auth/oauth/google/callback',
  'oauth.yandex.redirectUri':
    'http://localhost:3010/api/v1/auth/oauth/yandex/callback',
};

function createRedisStub() {
  const store = new Map<string, unknown>();
  const stub = {
    get: vi.fn(async (key: string) => (store.get(key) ?? null) as never),
    set: vi.fn(async (key: string, value: unknown) => {
      store.set(key, value);
    }),
    setNx: vi.fn(async (key: string, value: unknown) => {
      if (store.has(key)) return false;
      store.set(key, value);
      return true;
    }),
    del: vi.fn(async (...keys: string[]) => {
      let deleted = 0;
      for (const key of keys) {
        if (store.delete(key)) deleted += 1;
      }
      return deleted;
    }),
    consume: vi.fn(async (key: string) => {
      const value = store.get(key) ?? null;
      store.delete(key);
      return value as never;
    }),
  };
  return { store, stub };
}

function createUser(overrides: Partial<User> = {}): User {
  return {
    id: 1,
    name: 'User',
    email: 'user@example.com',
    role: UserRole.USER,
    isActive: true,
    passwordSet: true,
    ...overrides,
  } as User;
}

function createService(
  options: { enabled?: boolean; existingUser?: User | null } = {},
) {
  const accounts: OAuthAccount[] = [];
  const accountsRepository = {
    findOne: vi.fn(async ({ where }: { where: Partial<OAuthAccount> }) => {
      return (
        accounts.find(
          (item) =>
            (where.userId === undefined || item.userId === where.userId) &&
            (where.provider === undefined ||
              item.provider === where.provider) &&
            (where.providerAccountId === undefined ||
              item.providerAccountId === where.providerAccountId),
        ) ?? null
      );
    }),
    find: vi.fn(async ({ where }: { where: { userId: number } }) => {
      return accounts.filter((item) => item.userId === where.userId);
    }),
    create: vi.fn((data: Partial<OAuthAccount>) => data as OAuthAccount),
    save: vi.fn(async (entity: OAuthAccount) => {
      accounts.push(entity);
      return entity;
    }),
    remove: vi.fn(async (entity: OAuthAccount) => {
      const index = accounts.indexOf(entity);
      if (index >= 0) accounts.splice(index, 1);
      return entity;
    }),
  };
  const providerService = {
    isEnabled: vi.fn(() => options.enabled ?? true),
    buildAuthorizationUrl: vi.fn(
      async (provider: string, params: { state: string }) =>
        `https://provider.example/${provider}/authorize?state=${params.state}`,
    ),
    exchangeCode: vi.fn(async () => ({
      providerAccountId: 'provider-1',
      email: 'user@example.com',
      emailVerified: true,
      name: 'OAuth User',
    })),
  };
  const usersService = {
    findById: vi.fn(async () => options.existingUser ?? createUser()),
    findByIdOrFail: vi.fn(async () => options.existingUser ?? createUser()),
    findByEmail: vi.fn(async () => options.existingUser ?? createUser()),
    create: vi.fn(async () => createUser({ id: 2 })),
  };
  const { store, stub: redisService } = createRedisStub();
  const configService = {
    getOrThrow: vi.fn((key: string) => configValues[key]),
  };
  const auditService = { log: vi.fn(async () => undefined) };

  const service = new OAuthService(
    accountsRepository as unknown as Repository<OAuthAccount>,
    providerService as unknown as OAuthProviderService,
    usersService as unknown as UsersService,
    redisService as unknown as RedisService,
    configService as unknown as ConfigService,
    auditService as unknown as AuditService,
  );

  return {
    service,
    accounts,
    store,
    accountsRepository,
    providerService,
    usersService,
  };
}

describe('OAuthService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('lists providers with their enabled state', () => {
    const { service } = createService({ enabled: false });
    expect(service.listProviders()).toEqual([
      { provider: 'google', enabled: false },
      { provider: 'yandex', enabled: false },
    ]);
  });

  it('starts Google OAuth with PKCE verifier and nonce stored in Redis', async () => {
    const { service, store, providerService } = createService();

    const url = await service.start('google');
    expect(url).toContain('https://provider.example/google/authorize?state=');

    const stateEntry = [...store.entries()].find(([key]) =>
      key.startsWith(OAUTH_STATE_PREFIX),
    );
    expect(stateEntry).toBeDefined();
    const record = stateEntry?.[1] as {
      provider: string;
      codeVerifier?: string;
      nonce?: string;
    };
    expect(record.provider).toBe('google');
    expect(record.codeVerifier).toBeTruthy();
    expect(record.nonce).toBeTruthy();
    expect(providerService.buildAuthorizationUrl).toHaveBeenCalledWith(
      'google',
      expect.objectContaining({
        state: stateEntry?.[0].slice(OAUTH_STATE_PREFIX.length),
        codeVerifier: record.codeVerifier,
        nonce: record.nonce,
      }),
    );
  });

  it('rejects unsupported and disabled providers', async () => {
    const { service } = createService();
    await expect(service.start('github')).rejects.toThrow(
      'OAuth provider github is not supported',
    );

    const disabled = createService({ enabled: false });
    await expect(disabled.service.start('yandex')).rejects.toThrow(
      'OAuth provider yandex is not configured',
    );
  });

  it('handles callback errors and missing parameters with frontend error redirects', async () => {
    const { service } = createService();
    await expect(
      service.handleCallback('google', { error: 'access_denied' }),
    ).resolves.toBe('http://localhost:5173/login?oauthError=access_denied');
    await expect(service.handleCallback('google', {})).resolves.toBe(
      'http://localhost:5173/login?oauthError=missing_params',
    );
  });

  it('rejects an unknown or mismatched state and consumes it', async () => {
    const { service, store } = createService();
    await expect(
      service.handleCallback('google', { state: 'unknown', code: 'code-1' }),
    ).resolves.toBe('http://localhost:5173/login?oauthError=invalid_state');

    const { service: second, store: secondStore } = createService();
    await second.start('yandex');
    const stateKey = [...secondStore.keys()].find((key) =>
      key.startsWith(OAUTH_STATE_PREFIX),
    );
    const state = stateKey?.slice(OAUTH_STATE_PREFIX.length) ?? '';
    await expect(
      second.handleCallback('google', { state, code: 'code-1' }),
    ).resolves.toBe('http://localhost:5173/login?oauthError=invalid_state');
    expect(secondStore.has(stateKey as string)).toBe(false);
    expect(store.size).toBe(0);
  });

  it('exchanges the provider code, issues a one-time app code and redirects with provider', async () => {
    const { service, store, providerService } = createService();
    await service.start('google');
    const stateKey = [...store.keys()].find((key) =>
      key.startsWith(OAUTH_STATE_PREFIX),
    );
    const state = stateKey?.slice(OAUTH_STATE_PREFIX.length) ?? '';

    const redirect = await service.handleCallback('google', {
      state,
      code: 'provider-code',
    });
    expect(redirect).toMatch(
      /^http:\/\/localhost:5173\/oauth\/callback\?code=[a-f0-9]+&provider=google$/,
    );
    expect(providerService.exchangeCode).toHaveBeenCalledWith(
      'google',
      expect.objectContaining({
        code: 'provider-code',
        callbackUrl: expect.stringContaining('code=provider-code'),
      }),
    );

    const appCode = new URL(redirect).searchParams.get('code') as string;
    expect(store.has(`${OAUTH_CODE_PREFIX}${appCode}`)).toBe(true);

    const user = await service.exchange('google', appCode);
    expect(user.id).toBe(1);
    expect(store.has(`${OAUTH_CODE_PREFIX}${appCode}`)).toBe(false);
    await expect(service.exchange('google', appCode)).rejects.toThrow(
      'The OAuth code is invalid or expired',
    );
  });

  it('rejects exchanging a code issued for another provider', async () => {
    const { service, store } = createService();
    await service.start('yandex');
    const stateKey = [...store.keys()].find((key) =>
      key.startsWith(OAUTH_STATE_PREFIX),
    );
    const state = stateKey?.slice(OAUTH_STATE_PREFIX.length) ?? '';
    const redirect = await service.handleCallback('yandex', {
      state,
      code: 'provider-code',
    });
    const appCode = new URL(redirect).searchParams.get('code') as string;

    await expect(service.exchange('google', appCode)).rejects.toThrow(
      'The OAuth code is invalid or expired',
    );
  });

  it('blocks inactive accounts and unverified emails', async () => {
    const inactive = createService({
      existingUser: createUser({ isActive: false }),
    });
    await inactive.service.start('google');
    const stateKey = [...inactive.store.keys()].find((key) =>
      key.startsWith(OAUTH_STATE_PREFIX),
    );
    const state = stateKey?.slice(OAUTH_STATE_PREFIX.length) ?? '';
    await expect(
      inactive.service.handleCallback('google', {
        state,
        code: 'provider-code',
      }),
    ).resolves.toBe('http://localhost:5173/login?oauthError=account_disabled');

    const unverified = createService();
    unverified.providerService.exchangeCode.mockResolvedValue({
      providerAccountId: 'provider-2',
      email: 'user@example.com',
      emailVerified: false,
      name: 'User',
    });
    await unverified.service.start('google');
    const unverifiedStateKey = [...unverified.store.keys()].find((key) =>
      key.startsWith(OAUTH_STATE_PREFIX),
    );
    const unverifiedState =
      unverifiedStateKey?.slice(OAUTH_STATE_PREFIX.length) ?? '';
    await expect(
      unverified.service.handleCallback('google', {
        state: unverifiedState,
        code: 'provider-code',
      }),
    ).resolves.toBe(
      'http://localhost:5173/login?oauthError=account_exists_link_required',
    );
  });

  it('links a provider to the current user through the link flow', async () => {
    const { service, store, accounts, providerService } = createService();
    providerService.exchangeCode.mockResolvedValue({
      providerAccountId: 'provider-link',
      email: 'user@example.com',
      emailVerified: true,
      name: 'OAuth User',
    });

    await service.start('google', 1);
    const stateKey = [...store.keys()].find((key) =>
      key.startsWith(OAUTH_STATE_PREFIX),
    );
    const state = stateKey?.slice(OAUTH_STATE_PREFIX.length) ?? '';
    await expect(
      service.handleCallback('google', { state, code: 'provider-code' }),
    ).resolves.toBe('http://localhost:5173/profile?oauthLinked=google');
    expect(accounts).toHaveLength(1);
    expect(accounts[0]?.providerAccountId).toBe('provider-link');
  });

  it('prevents unlinking the last sign-in method when no password is set', async () => {
    const { service, accounts } = createService({
      existingUser: createUser({ passwordSet: false }),
    });
    accounts.push({
      id: 'acc-1',
      userId: 1,
      provider: 'google',
      providerAccountId: 'provider-1',
      email: 'user@example.com',
    } as OAuthAccount);

    await expect(service.unlink(1, 'google')).rejects.toThrow(
      'Cannot unlink the last sign-in method',
    );

    const withPassword = createService({
      existingUser: createUser({ passwordSet: true }),
    });
    withPassword.accounts.push({
      id: 'acc-1',
      userId: 1,
      provider: 'google',
      providerAccountId: 'provider-1',
      email: 'user@example.com',
    } as OAuthAccount);
    await expect(withPassword.service.unlink(1, 'google')).resolves.toEqual({
      success: true,
    });
    expect(withPassword.accounts).toHaveLength(0);
  });
});
