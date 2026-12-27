import { generate } from 'otplib';
import type { ConfigService } from '@nestjs/config';
import type { Repository } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PasswordService } from '@app/common/common/security/password.service.js';
import type { RedisService } from '@app/common/redis/redis.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { UsersService } from '../users/users.service.js';
import { MfaService } from './mfa.service.js';
import type { UserMfa } from './user-mfa.entity.js';

const configValues: Record<string, unknown> = {
  'otp.totpIssuer': 'Fullstack Test',
  'otp.hmacSecret': 'test-mfa-secret',
  'otp.mfaEncryptionKey': 'test-mfa-encryption-key',
  'otp.challengeTtlSeconds': 300,
};

function createRedisStub() {
  const store = new Map<string, unknown>();
  const stub = {
    get: vi.fn(async (key: string) => (store.get(key) ?? null) as never),
    set: vi.fn(async (key: string, value: unknown) => {
      store.set(key, value);
    }),
    del: vi.fn(async (...keys: string[]) => {
      let deleted = 0;
      for (const key of keys) {
        if (store.delete(key)) deleted += 1;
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
    consume: vi.fn(async (key: string) => {
      const value = store.get(key) ?? null;
      store.delete(key);
      return value as never;
    }),
    expire: vi.fn(async () => 1),
  };
  return { store, stub };
}

function createService(
  options: { passwordMatches?: boolean; passwordSet?: boolean } = {},
) {
  const records: UserMfa[] = [];
  const saveRecord = async (entity: UserMfa) => {
    const existing = records.findIndex(
      (item) =>
        (entity.id !== undefined && item.id === entity.id) ||
        item.userId === entity.userId,
    );
    if (existing >= 0) {
      records[existing] = entity;
    } else {
      if (!entity.id) entity.id = `mfa-${records.length + 1}`;
      records.push(entity);
    }
    return entity;
  };
  const mfaRepository = {
    findOne: vi.fn(
      async ({ where }: { where: { userId?: number; id?: string } }) => {
        return (
          records.find(
            (item) =>
              (where.userId === undefined || item.userId === where.userId) &&
              (where.id === undefined || item.id === where.id),
          ) ?? null
        );
      },
    ),
    create: vi.fn((data: Partial<UserMfa>) => data as UserMfa),
    save: vi.fn(saveRecord),
    remove: vi.fn(async (entity: UserMfa) => {
      const index = records.indexOf(entity);
      if (index >= 0) records.splice(index, 1);
      return entity;
    }),
    manager: {
      transaction: vi.fn(
        async (callback: (manager: unknown) => Promise<boolean>) => {
          const manager = {
            findOne: vi.fn(
              async (
                _entity: unknown,
                options: { where: { userId?: number; id?: string } },
              ) => mfaRepository.findOne(options),
            ),
            save: mfaRepository.save,
          };
          return callback(manager);
        },
      ),
    },
  };
  const usersService = {
    findByIdWithPassword: vi.fn(async () => ({
      id: 1,
      email: 'user@example.com',
      passwordHash: 'hash',
      passwordSet: options.passwordSet ?? true,
    })),
  };
  const passwordService = {
    verify: vi.fn(async () => options.passwordMatches ?? true),
  };
  const { store, stub: redisService } = createRedisStub();
  const configService = {
    getOrThrow: vi.fn((key: string) => configValues[key]),
  };
  const auditService = { log: vi.fn(async () => undefined) };

  const service = new MfaService(
    mfaRepository as unknown as Repository<UserMfa>,
    usersService as unknown as UsersService,
    passwordService as unknown as PasswordService,
    redisService as unknown as RedisService,
    configService as unknown as ConfigService,
    auditService as unknown as AuditService,
  );

  return {
    service,
    records,
    store,
    mfaRepository,
    usersService,
    passwordService,
  };
}

describe('MfaService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('sets up MFA with an encrypted secret and enables it with a valid TOTP code', async () => {
    const { service, records } = createService();

    const setup = await service.setup(1, 'user@example.com');
    expect(setup.secret).toMatch(/^[A-Z2-7]+=*$/);
    expect(setup.otpauthUrl).toContain('otpauth://totp/');
    expect(setup.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(records[0]?.secretEncrypted).not.toContain(setup.secret);
    expect(records[0]?.enabled).toBe(false);

    const code = await generate({ secret: setup.secret });
    const enabled = await service.enable(1, code);
    expect(enabled.enabled).toBe(true);
    expect(enabled.backupCodes).toHaveLength(8);
    expect(records[0]?.enabled).toBe(true);
    expect(records[0]?.backupCodeHashes).toHaveLength(8);

    await expect(service.setup(1, 'user@example.com')).rejects.toThrow(
      'MFA is already enabled',
    );
  });

  it('rejects enabling with an invalid code', async () => {
    const { service } = createService();
    await service.setup(1, 'user@example.com');

    await expect(service.enable(1, '000000')).rejects.toThrow(
      'Invalid authentication code',
    );
  });

  it('rejects a truncated GCM authentication tag on the MFA secret', async () => {
    const { service, records } = createService();
    const setup = await service.setup(1, 'user@example.com');
    const record = records[0]!;
    const parts = record.secretEncrypted.split('.');
    parts[1] = Buffer.from('short').toString('base64');
    record.secretEncrypted = parts.join('.');

    await expect(
      service.enable(1, await generate({ secret: setup.secret })),
    ).rejects.toThrow();
  });

  it('verifies a challenge with TOTP and consumes the challenge', async () => {
    const { service } = createService();
    const setup = await service.setup(1, 'user@example.com');
    await service.enable(1, await generate({ secret: setup.secret }));

    const token = await service.createChallenge(1);
    const code = await generate({ secret: setup.secret });
    await expect(service.verifyChallenge(token, code)).resolves.toBe(1);
    await expect(service.verifyChallenge(token, code)).rejects.toThrow(
      'The MFA challenge is invalid or expired',
    );
  });

  it('accepts a backup code once and locks the challenge after repeated failures', async () => {
    const { service } = createService();
    const setup = await service.setup(1, 'user@example.com');
    const enabled = await service.enable(
      1,
      await generate({ secret: setup.secret }),
    );
    const backupCode = enabled.backupCodes[0] as string;

    const firstToken = await service.createChallenge(1);
    await expect(service.verifyChallenge(firstToken, backupCode)).resolves.toBe(
      1,
    );

    const secondToken = await service.createChallenge(1);
    await expect(
      service.verifyChallenge(secondToken, backupCode),
    ).rejects.toThrow('Invalid authentication code');

    for (let attempt = 0; attempt < 4; attempt += 1) {
      await expect(
        service.verifyChallenge(secondToken, 'WRONGCODE'),
      ).rejects.toThrow('Invalid authentication code');
    }
    await expect(
      service.verifyChallenge(secondToken, 'WRONGCODE'),
    ).rejects.toThrow('The MFA challenge is invalid or expired');
  });

  it('requires the password and a valid second factor to disable MFA', async () => {
    const wrongPassword = createService({ passwordMatches: false });
    const setup = await wrongPassword.service.setup(1, 'user@example.com');
    await wrongPassword.service.enable(
      1,
      await generate({ secret: setup.secret }),
    );
    await expect(
      wrongPassword.service.disable(
        1,
        'bad-password',
        await generate({ secret: setup.secret }),
      ),
    ).rejects.toThrow('Invalid password');

    const ok = createService();
    const okSetup = await ok.service.setup(1, 'user@example.com');
    await ok.service.enable(1, await generate({ secret: okSetup.secret }));
    await expect(
      ok.service.disable(
        1,
        'password',
        await generate({ secret: okSetup.secret }),
      ),
    ).resolves.toEqual({ success: true });
    await expect(ok.service.getStatus(1)).resolves.toEqual({ enabled: false });
  });

  it('disables MFA without a password for OAuth-only accounts', async () => {
    const oauthOnly = createService({ passwordSet: false });
    const setup = await oauthOnly.service.setup(1, 'user@example.com');
    await oauthOnly.service.enable(1, await generate({ secret: setup.secret }));

    await expect(
      oauthOnly.service.disable(
        1,
        undefined,
        await generate({ secret: setup.secret }),
      ),
    ).resolves.toEqual({ success: true });
    expect(oauthOnly.passwordService.verify).not.toHaveBeenCalled();
  });
});
