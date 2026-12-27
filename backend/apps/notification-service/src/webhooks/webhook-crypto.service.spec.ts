import type { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { WebhookCryptoService } from './webhook-crypto.service.js';

function createService(
  values: Record<string, unknown> = {},
): WebhookCryptoService {
  const config: Record<string, unknown> = {
    'webhooks.encryptionKey': 'test-encryption-key',
    'webhooks.timestampToleranceSeconds': 300,
    ...values,
  };
  const configService = {
    getOrThrow: (key: string) => {
      if (!(key in config)) {
        throw new Error(`Missing config ${key}`);
      }
      return config[key];
    },
  };
  return new WebhookCryptoService(configService as unknown as ConfigService);
}

describe('WebhookCryptoService', () => {
  it('encrypts and decrypts endpoint secrets', () => {
    const service = createService();
    const secret = service.generateSecret();
    expect(secret.startsWith('whsec_')).toBe(true);
    const encrypted = service.encrypt(secret);
    expect(encrypted).not.toContain(secret);
    expect(service.decrypt(encrypted)).toBe(secret);
  });

  it('rejects tampered ciphertext', () => {
    const service = createService();
    const encrypted = service.encrypt('whsec_test');
    const parts = encrypted.split('.');
    parts[3] = Buffer.from('tampered').toString('base64');
    expect(() => service.decrypt(parts.join('.'))).toThrow();
  });

  it('rejects a truncated GCM authentication tag', () => {
    const service = createService();
    const encrypted = service.encrypt('whsec_test');
    const parts = encrypted.split('.');
    parts[2] = Buffer.from('short').toString('base64');
    expect(() => service.decrypt(parts.join('.'))).toThrow();
  });

  it('signs timestamp + raw body and verifies in constant time', () => {
    const service = createService();
    const rawBody = '{"id":"evt-1","type":"order.paid.v1"}';
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = service.sign('whsec_test', timestamp, rawBody);
    const expected = `sha256=${createHmac('sha256', 'whsec_test')
      .update(`${timestamp}.${rawBody}`)
      .digest('hex')}`;
    expect(signature).toBe(expected);
    expect(service.verify('whsec_test', timestamp, rawBody, signature)).toBe(
      true,
    );
    expect(
      service.verify('whsec_test', timestamp, rawBody, signature.slice(7)),
    ).toBe(true);
    expect(service.verify('whsec_other', timestamp, rawBody, signature)).toBe(
      false,
    );
    expect(service.verify('whsec_test', timestamp, rawBody, undefined)).toBe(
      false,
    );
    expect(
      service.verify('whsec_test', timestamp, `${rawBody} `, signature),
    ).toBe(false);
  });

  it('verifies raw-body signatures without timestamp', () => {
    const service = createService();
    const rawBody = '{"ok":true}';
    const digest = createHmac('sha256', 'whsec_test')
      .update(rawBody)
      .digest('hex');
    expect(service.verifyRaw('whsec_test', rawBody, `sha256=${digest}`)).toBe(
      true,
    );
    expect(service.verifyRaw('whsec_test', rawBody, digest)).toBe(true);
    expect(service.verifyRaw('whsec_test', rawBody, 'sha256=deadbeef')).toBe(
      false,
    );
  });

  it('validates timestamps inside the tolerance window', () => {
    const service = createService();
    const nowSeconds = Math.floor(Date.now() / 1000);
    expect(service.isTimestampValid(String(nowSeconds))).toBe(true);
    expect(service.isTimestampValid(String(nowSeconds - 299))).toBe(true);
    expect(service.isTimestampValid(String(nowSeconds - 301))).toBe(false);
    expect(service.isTimestampValid(String(nowSeconds * 1000))).toBe(true);
    expect(service.isTimestampValid('')).toBe(false);
    expect(service.isTimestampValid('not-a-number')).toBe(false);
  });
});
