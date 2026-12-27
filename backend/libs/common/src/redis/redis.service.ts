import { Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';

@Injectable()
export class RedisService {
  private readonly logger = new Logger('Redis');

  constructor(private readonly client: Redis) {}

  getClient(): Redis {
    return this.client;
  }

  async ping(): Promise<string> {
    return this.client.ping();
  }

  async get<T = unknown>(key: string): Promise<T | null> {
    const value = await this.client.get(key);
    if (value === null) {
      return null;
    }

    try {
      return JSON.parse(value) as T;
    } catch {
      return value as unknown as T;
    }
  }

  async set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    const payload = typeof value === 'string' ? value : JSON.stringify(value);
    if (ttlSeconds && ttlSeconds > 0) {
      await this.client.set(key, payload, 'EX', ttlSeconds);
      return;
    }

    await this.client.set(key, payload);
  }

  /**
   * Atomic SET NX with TTL used by the notification idempotency guard.
   * Returns true only when the key was newly acquired.
   */
  async setNx(
    key: string,
    value: string,
    ttlSeconds: number,
  ): Promise<boolean> {
    const result = await this.client.set(key, value, 'EX', ttlSeconds, 'NX');
    return result === 'OK';
  }

  async del(...keys: string[]): Promise<number> {
    if (keys.length === 0) {
      return 0;
    }
    return this.client.del(...keys);
  }

  async getRaw(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async incr(key: string): Promise<number> {
    return this.client.incr(key);
  }

  /**
   * Atomically increments a counter and sets its TTL on the first increment.
   * Prevents keys without expiry when the process crashes between INCR/EXPIRE.
   */
  async incrementWithTtl(key: string, ttlSeconds: number): Promise<number> {
    const script = `
      local current = redis.call('INCR', KEYS[1])
      if current == 1 then
        redis.call('EXPIRE', KEYS[1], ARGV[1])
      end
      return current
    `;
    const result = await this.client.eval(script, 1, key, String(ttlSeconds));
    return Number(result);
  }

  /**
   * Atomically reads and deletes a key (GETDEL via Lua). Returns null when the
   * key did not exist, so only one concurrent caller can consume it.
   */
  async consume<T = unknown>(key: string): Promise<T | null> {
    const script = `
      local value = redis.call('GET', KEYS[1])
      if value then
        redis.call('DEL', KEYS[1])
      end
      return value
    `;
    const value = await this.client.eval(script, 1, key);
    if (value === null || value === undefined) {
      return null;
    }
    const text =
      typeof value === 'string'
        ? value
        : Buffer.isBuffer(value)
          ? value.toString('utf8')
          : JSON.stringify(value);
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  }

  /**
   * Atomically deletes a key only when its current raw value equals
   * `expected`. Returns true when the key was consumed.
   */
  async consumeIfEquals(key: string, expected: string): Promise<boolean> {
    const script = `
      local value = redis.call('GET', KEYS[1])
      if value == ARGV[1] then
        redis.call('DEL', KEYS[1])
        return 1
      end
      return 0
    `;
    const result = await this.client.eval(script, 1, key, expected);
    return Number(result) === 1;
  }

  /**
   * Atomically replaces a key only when its current raw value matches
   * `expected`. Used for single-use refresh token rotation.
   */
  async compareAndSet(
    key: string,
    expected: string,
    next: string,
    ttlSeconds: number,
  ): Promise<boolean> {
    const script = `
      local current = redis.call('GET', KEYS[1])
      if not current then
        return 0
      end
      if current ~= ARGV[1] then
        return 0
      end
      redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
      return 1
    `;
    const result = await this.client.eval(
      script,
      1,
      key,
      expected,
      next,
      String(ttlSeconds),
    );
    return Number(result) === 1;
  }

  async expire(key: string, ttlSeconds: number): Promise<number> {
    return this.client.expire(key, ttlSeconds);
  }

  async ttl(key: string): Promise<number> {
    return this.client.ttl(key);
  }

  /**
   * Deletes keys by prefix using SCAN to avoid blocking Redis with KEYS.
   * Returns the number of deleted keys.
   */
  async delByPrefix(prefix: string): Promise<number> {
    let cursor = '0';
    let deleted = 0;

    do {
      const [nextCursor, keys] = await this.client.scan(
        cursor,
        'MATCH',
        `${prefix}*`,
        'COUNT',
        100,
      );
      cursor = nextCursor;

      if (keys.length > 0) {
        deleted += await this.client.del(...keys);
      }
    } while (cursor !== '0');

    if (deleted > 0) {
      this.logger.log(
        JSON.stringify({
          event: 'redis.cache.invalidated_prefix',
          prefix,
          deleted,
        }),
      );
    }

    return deleted;
  }

  async publish(channel: string, message: unknown): Promise<number> {
    const payload =
      typeof message === 'string' ? message : JSON.stringify(message);
    return this.client.publish(channel, payload);
  }
}
