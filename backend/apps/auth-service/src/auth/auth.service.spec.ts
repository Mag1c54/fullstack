import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import type { AuditService } from '../audit/audit.service.js';
import type { PasswordService } from '@app/common/common/security/password.service.js';
import type { RedisService } from '@app/common/redis/redis.service.js';
import type { User } from '../users/user.entity.js';
import { UserRole } from '../users/user-role.enum.js';
import type { UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';

const user = {
  id: 1,
  name: 'Demo User',
  email: 'user@example.com',
  role: UserRole.USER,
  isActive: true,
} as unknown as User;

function rawValue(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function createRedisStub() {
  const store = new Map<string, unknown>();

  const stub = {
    get: vi.fn(async (key: string) => (store.get(key) ?? null) as never),
    getRaw: vi.fn(async (key: string) => {
      if (!store.has(key)) return null;
      return rawValue(store.get(key));
    }),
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
        if (store.delete(key)) {
          deleted += 1;
        }
      }
      return deleted;
    }),
    incr: vi.fn(async (key: string) => {
      const next = Number(store.get(key) ?? 0) + 1;
      store.set(key, next);
      return next;
    }),
    incrementWithTtl: vi.fn(async (key: string) => {
      const next = Number(store.get(key) ?? 0) + 1;
      store.set(key, next);
      return next;
    }),
    consumeIfEquals: vi.fn(async (key: string, expected: string) => {
      if (!store.has(key) || rawValue(store.get(key)) !== expected) {
        return false;
      }
      store.delete(key);
      return true;
    }),
    compareAndSet: vi.fn(
      async (key: string, expected: string, next: string) => {
        if (!store.has(key) || rawValue(store.get(key)) !== expected) {
          return false;
        }
        store.set(key, next);
        return true;
      },
    ),
    expire: vi.fn(async () => 1),
  };

  return { store, stub };
}

function createService(options: { nodeEnv?: string; user?: User | null } = {}) {
  const { store, stub: redisService } = createRedisStub();
  const usersService = {
    findByEmail: vi.fn(async (email: string) => {
      if (options.user === null) {
        return null;
      }
      const source = options.user ?? user;
      return {
        id: source.id,
        name: source.name,
        email,
        role: source.role,
        isActive: source.isActive,
      };
    }),
    update: vi.fn(async () => user),
  };
  const configService = {
    get: vi.fn((key: string) =>
      key === 'app.nodeEnv' ? (options.nodeEnv ?? 'test') : undefined,
    ),
  };

  const mfaService = {
    isEnabled: vi.fn(async () => false),
    createChallenge: vi.fn(async () => 'challenge-token'),
  };
  const notificationClient = {
    sendEmail: vi.fn(async () => undefined),
    sendSms: vi.fn(async () => undefined),
  };

  const service = new AuthService(
    usersService as unknown as UsersService,
    {} as PasswordService,
    {} as JwtService,
    configService as unknown as ConfigService,
    { log: vi.fn() } as unknown as AuditService,
    redisService as unknown as RedisService,
    mfaService as never,
    notificationClient as never,
  );

  return {
    service,
    store,
    redisService,
    usersService,
    configService,
    mfaService,
    notificationClient,
  };
}

describe('AuthService password reset', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('exposes the reset code only in development and test environments', async () => {
    const dev = createService({ nodeEnv: 'development' });
    const devResult = await dev.service.forgotPassword(
      'user@example.com',
      '10.0.0.1',
    );

    expect(devResult.devCode).toMatch(/^\d{6}$/);

    const staging = createService({ nodeEnv: 'staging' });
    const stagingResult = await staging.service.forgotPassword(
      'user@example.com',
      '10.0.0.2',
    );

    expect(stagingResult.devCode).toBeUndefined();
    expect(stagingResult.message).toContain('If the account exists');
  });

  it('rate limits password reset requests per IP', async () => {
    const { service } = createService({ user: null });

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await service.forgotPassword('nobody@example.com', '10.0.0.3');
    }

    await expect(
      service.forgotPassword('nobody@example.com', '10.0.0.3'),
    ).rejects.toThrow(
      'Too many password reset attempts. Please try again later.',
    );
  });

  it('invalidates the reset code after five failed attempts', async () => {
    const { service, store, usersService, redisService } = createService();
    const resetKey = 'password-reset:1';
    store.set(resetKey, { code: '123456' });

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(
        service.resetPassword(
          {
            email: 'user@example.com',
            code: '999999',
            newPassword: 'NewStrongPass1',
          },
          '10.0.0.4',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    }

    expect(store.has(resetKey)).toBe(false);
    expect(store.has('password-reset-attempts:1')).toBe(false);
    expect(redisService.del).toHaveBeenCalledWith(
      resetKey,
      'password-reset-attempts:1',
    );
    expect(usersService.update).not.toHaveBeenCalled();

    await expect(
      service.resetPassword(
        {
          email: 'user@example.com',
          code: '123456',
          newPassword: 'NewStrongPass1',
        },
        '10.0.0.4',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('changes the password, clears reset state and revokes the refresh token on success', async () => {
    const { service, store, usersService, redisService } = createService();
    store.set('password-reset:1', { code: '123456' });

    await expect(
      service.resetPassword(
        {
          email: 'user@example.com',
          code: '123456',
          newPassword: 'NewStrongPass1',
        },
        '10.0.0.5',
      ),
    ).resolves.toEqual({ success: true });

    expect(usersService.update).toHaveBeenCalledWith(1, {
      password: 'NewStrongPass1',
    });
    expect(store.has('password-reset:1')).toBe(false);
    expect(redisService.del).toHaveBeenCalledWith('refresh-token:user:1');
  });

  it('sends the reset code by email and drops it when delivery fails', async () => {
    const ok = createService();
    const result = await ok.service.forgotPassword(
      'user@example.com',
      '10.0.0.6',
    );
    expect(ok.notificationClient.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'user@example.com',
        text: expect.stringContaining(result.devCode as string),
      }),
    );
    expect(ok.store.has('password-reset:1')).toBe(true);

    const failing = createService();
    failing.notificationClient.sendEmail.mockRejectedValue(
      new Error('mail down'),
    );
    const failedResult = await failing.service.forgotPassword(
      'user@example.com',
      '10.0.0.7',
    );
    expect(failedResult.message).toContain('If the account exists');
    expect(failing.store.has('password-reset:1')).toBe(false);
  });
});
