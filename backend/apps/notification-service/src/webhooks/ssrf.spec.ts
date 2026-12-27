import { describe, expect, it } from 'vitest';
import {
  webhookBackoffMs,
  WEBHOOK_RETRY_DELAYS_MS,
} from './webhooks.constants.js';
import { isBlockedIp, parseSafeWebhookUrl } from './ssrf.js';

describe('SSRF guard', () => {
  it('blocks private, loopback, link-local and metadata addresses', () => {
    expect(isBlockedIp('127.0.0.1')).toBe(true);
    expect(isBlockedIp('10.0.0.5')).toBe(true);
    expect(isBlockedIp('172.16.0.10')).toBe(true);
    expect(isBlockedIp('192.168.1.10')).toBe(true);
    expect(isBlockedIp('169.254.169.254')).toBe(true);
    expect(isBlockedIp('100.64.1.1')).toBe(true);
    expect(isBlockedIp('0.0.0.0')).toBe(true);
    expect(isBlockedIp('::1')).toBe(true);
    expect(isBlockedIp('fc00::1')).toBe(true);
    expect(isBlockedIp('fe80::1')).toBe(true);
    expect(isBlockedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isBlockedIp('192.88.99.1')).toBe(true);
    expect(isBlockedIp('198.51.100.10')).toBe(true);
    expect(isBlockedIp('203.0.113.10')).toBe(true);
    expect(isBlockedIp('fec0::1')).toBe(true);
    expect(isBlockedIp('2001::1')).toBe(true);
    expect(isBlockedIp('2002::1')).toBe(true);
    expect(isBlockedIp('100::1')).toBe(true);
    expect(isBlockedIp('::10.0.0.1')).toBe(true);
    expect(isBlockedIp('93.184.216.34')).toBe(false);
  });

  it('validates webhook URL syntax and blocks unsafe hosts', () => {
    const options = { allowHttp: false, allowPrivateHosts: false };
    expect(() =>
      parseSafeWebhookUrl('http://example.com/hook', options),
    ).toThrow();
    expect(() =>
      parseSafeWebhookUrl('https://user:pass@example.com/hook', options),
    ).toThrow();
    expect(() =>
      parseSafeWebhookUrl('https://127.0.0.1/hook', options),
    ).toThrow();
    expect(() =>
      parseSafeWebhookUrl('https://192.168.0.2/hook', options),
    ).toThrow();
    expect(() => parseSafeWebhookUrl('https://[::1]/hook', options)).toThrow();
    expect(() => parseSafeWebhookUrl('https://redis/hook', options)).toThrow();
    expect(() =>
      parseSafeWebhookUrl('https://localhost./hook', options),
    ).toThrow();
    expect(
      parseSafeWebhookUrl('https://93.184.216.34/hook', options).url.hostname,
    ).toBe('93.184.216.34');
    const local = parseSafeWebhookUrl('http://localhost:3000/hook', {
      allowHttp: true,
      allowPrivateHosts: true,
    });
    expect(local.url.protocol).toBe('http:');
  });
});

describe('webhookBackoffMs', () => {
  it('follows the configured retry schedule and caps at the last delay', () => {
    expect(webhookBackoffMs(1)).toBe(WEBHOOK_RETRY_DELAYS_MS[0]);
    expect(webhookBackoffMs(2)).toBe(WEBHOOK_RETRY_DELAYS_MS[1]);
    expect(webhookBackoffMs(99)).toBe(
      WEBHOOK_RETRY_DELAYS_MS[WEBHOOK_RETRY_DELAYS_MS.length - 1],
    );
  });
});
