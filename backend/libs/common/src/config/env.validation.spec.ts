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
});
