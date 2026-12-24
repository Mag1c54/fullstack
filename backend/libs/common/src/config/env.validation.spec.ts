import { describe, expect, it } from 'vitest';
import { validateEnvironment } from './env.validation.js';

const baseEnv = {
  JWT_SECRET: 'test-jwt-secret-with-at-least-16-chars',
  REDIS_HOST: 'localhost',
  REDIS_PORT: '6379',
};

const databaseEnv = {
  ...baseEnv,
  DB_HOST: 'localhost',
  DB_PORT: '5432',
  DB_USERNAME: 'postgres',
  DB_PASSWORD: 'postgres',
  DB_DATABASE: 'auth_db',
};

describe('validateEnvironment', () => {
  it('requires database variables by default', () => {
    expect(() => validateEnvironment(baseEnv)).toThrow(/DB_HOST is required/);
  });

  it('accepts database-less services without DB_* variables', () => {
    const result = validateEnvironment(baseEnv, { requireDatabase: false });

    expect(result).toMatchObject({
      ...baseEnv,
      PORT: 3010,
      DB_PORT: 5432,
      REDIS_PORT: 6379,
    });
  });

  it('still validates database variables when they are provided', () => {
    expect(() =>
      validateEnvironment({ ...databaseEnv, DB_PORT: 'not-a-port' }),
    ).toThrow(/DB_PORT must be an integer between 1 and 65535/);
  });

  it('requires strong non-default secrets in production', () => {
    expect(() =>
      validateEnvironment(
        {
          ...baseEnv,
          NODE_ENV: 'production',
          JWT_SECRET: 'too-short-secret',
          INTERNAL_API_KEY: 'x'.repeat(32),
        },
        { requireDatabase: false },
      ),
    ).toThrow(/JWT_SECRET must be at least 32 characters long in production/);

    expect(() =>
      validateEnvironment(
        {
          ...baseEnv,
          NODE_ENV: 'production',
          JWT_SECRET: 'x'.repeat(32),
        },
        { requireDatabase: false },
      ),
    ).toThrow(/INTERNAL_API_KEY is required in production/);

    expect(() =>
      validateEnvironment(
        {
          ...baseEnv,
          NODE_ENV: 'production',
          JWT_SECRET: 'x'.repeat(32),
          INTERNAL_API_KEY: 'change-me-internal-api-key-at-least-16-chars',
        },
        { requireDatabase: false },
      ),
    ).toThrow(/INTERNAL_API_KEY must be changed before running in production/);
  });

  it('accepts strong production secrets without database requirements', () => {
    const result = validateEnvironment(
      {
        ...baseEnv,
        NODE_ENV: 'production',
        JWT_SECRET: 'a-strong-production-jwt-secret-value-1234',
        INTERNAL_API_KEY: 'a-strong-internal-api-key-value',
      },
      { requireDatabase: false },
    );

    expect(result.NODE_ENV).toBe('production');
  });
});
