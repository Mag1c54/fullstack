import { HttpException, HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RedisService } from '@app/common/redis/redis.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { NotificationClient } from './notification.client.js';
import { OtpService } from './otp.service.js';

const configValues: Record<string, unknown> = {
  'otp.length': 6,
  'otp.ttlSeconds': 300,
  'otp.resendCooldownSeconds': 60,
  'otp.maxAttempts': 3,
  'otp.rateLimitWindowSeconds': 600,
  'otp.rateLimitMax': 5,
  'otp.hmacSecret': 'test-otp-secret',
  'app.nodeEnv': 'test',
};

function rawValue(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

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
    expire: vi.fn(async () => 1),
  };
  return { store, stub };
}

function createService(
  overrides: { nodeEnv?: string; rateLimitMax?: number } = {},
) {
  const { store, stub: redisService } = createRedisStub();
  const configService = {
    getOrThrow: vi.fn((key: string) => configValues[key]),
    get: vi.fn((key: string) => {
      if (key === 'app.nodeEnv') return overrides.nodeEnv ?? 'test';
      return configValues[key];
    }),
  };
  const auditService = { log: vi.fn(async () => undefined) };
  const notificationClient = {
    sendEmail: vi.fn(async (_input: unknown) => undefined),
    sendSms: vi.fn(async (_input: unknown) => undefined),
  };

  const service = new OtpService(
    configService as unknown as ConfigService,
    redisService as unknown as RedisService,
    auditService as unknown as AuditService,
    notificationClient as unknown as NotificationClient,
  );

  return {
    service,
    store,
    redisService,
    configService,
    auditService,
    notificationClient,
  };
}

describe('OtpService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('stores a hashed code, dispatches email and exposes devCode only in dev/test', async () => {
    const { service, store, notificationClient } = createService();

    const result = await service.requestCode({
      channel: 'email',
      purpose: 'login',
      subject: 'User@Example.com',
      email: 'user@example.com',
      ip: '10.0.0.1',
    });

    expect(result.devCode).toMatch(/^\d{6}$/);
    expect(notificationClient.sendEmail).toHaveBeenCalledTimes(1);
    const emailPayload = notificationClient.sendEmail.mock.calls[0]?.[0] as {
      to: string;
      text: string;
      dedupeKey: string;
    };
    expect(emailPayload.to).toBe('user@example.com');
    expect(emailPayload.text).toContain(result.devCode as string);
    expect(emailPayload.dedupeKey).toContain(result.devCode as string);

    const codeEntry = [...store.entries()].find(([key]) =>
      key.includes('otp:code:login:'),
    );
    expect(codeEntry).toBeDefined();
    expect(codeEntry?.[1]).not.toBe(result.devCode);
    expect(String(codeEntry?.[1])).toMatch(/^[a-f0-9]{64}$/);

    const prod = createService({ nodeEnv: 'production' });
    const prodResult = await prod.service.requestCode({
      channel: 'email',
      purpose: 'login',
      subject: 'user@example.com',
      email: 'user@example.com',
      ip: '10.0.0.2',
    });
    expect(prodResult.devCode).toBeUndefined();
  });

  it('dispatches SMS codes to the phone number', async () => {
    const { service, notificationClient } = createService();

    const result = await service.requestCode({
      channel: 'sms',
      purpose: 'phone_verify',
      subject: '+79991234567',
      phone: '+79991234567',
      ip: '10.0.0.3',
    });

    expect(notificationClient.sendSms).toHaveBeenCalledTimes(1);
    expect(notificationClient.sendSms.mock.calls[0]?.[0]).toMatchObject({
      phone: '+79991234567',
    });
    const smsCall = notificationClient.sendSms.mock.calls[0]?.[0] as
      { text: string } | undefined;
    expect(smsCall?.text).toContain(result.devCode as string);
  });

  it('enforces the resend cooldown per subject and purpose', async () => {
    const { service } = createService();
    const input = {
      channel: 'email' as const,
      purpose: 'login' as const,
      subject: 'user@example.com',
      email: 'user@example.com',
      ip: '10.0.0.4',
    };

    await service.requestCode(input);
    await expect(service.requestCode(input)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
  });

  it('rate limits requests per IP across different subjects', async () => {
    const { service } = createService();
    for (let i = 0; i < 5; i += 1) {
      await service.requestCode({
        channel: 'email',
        purpose: 'login',
        subject: `user${i}@example.com`,
        email: `user${i}@example.com`,
        ip: '10.0.0.5',
      });
    }

    await expect(
      service.requestCode({
        channel: 'email',
        purpose: 'login',
        subject: 'user5@example.com',
        email: 'user5@example.com',
        ip: '10.0.0.5',
      }),
    ).rejects.toBeInstanceOf(HttpException);
  });

  it('verifies a valid code once and rejects reuse', async () => {
    const { service, store } = createService();
    const requested = await service.requestCode({
      channel: 'email',
      purpose: 'login',
      subject: 'user@example.com',
      email: 'user@example.com',
      ip: '10.0.0.6',
    });

    await service.verifyCode({
      purpose: 'login',
      subject: 'user@example.com',
      code: requested.devCode as string,
    });

    expect(
      [...store.keys()].some((key) => key.includes('otp:code:login:')),
    ).toBe(false);
    await expect(
      service.verifyCode({
        purpose: 'login',
        subject: 'user@example.com',
        code: requested.devCode as string,
      }),
    ).rejects.toThrow('Invalid or expired verification code');
  });

  it('locks the code after too many wrong attempts', async () => {
    const { service, store } = createService();
    const requested = await service.requestCode({
      channel: 'email',
      purpose: 'login',
      subject: 'user@example.com',
      email: 'user@example.com',
      ip: '10.0.0.7',
    });
    const wrong = requested.devCode === '000000' ? '111111' : '000000';

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await expect(
        service.verifyCode({
          purpose: 'login',
          subject: 'user@example.com',
          code: wrong,
        }),
      ).rejects.toThrow('Invalid or expired verification code');
    }

    await expect(
      service.verifyCode({
        purpose: 'login',
        subject: 'user@example.com',
        code: requested.devCode as string,
      }),
    ).rejects.toThrow('Too many attempts. Request a new code.');
    expect(
      [...store.keys()].some((key) => key.includes('otp:lock:login:')),
    ).toBe(true);
  });

  it('clears code and cooldown when delivery fails', async () => {
    const { service, store, notificationClient } = createService();
    notificationClient.sendEmail.mockRejectedValueOnce(new Error('smtp down'));

    await expect(
      service.requestCode({
        channel: 'email',
        purpose: 'login',
        subject: 'user@example.com',
        email: 'user@example.com',
        ip: '10.0.0.8',
      }),
    ).rejects.toMatchObject({ status: HttpStatus.SERVICE_UNAVAILABLE });

    expect(
      [...store.keys()].some(
        (key) =>
          key.includes('otp:code:login:') ||
          key.includes('otp:cooldown:login:'),
      ),
    ).toBe(false);
  });
});
