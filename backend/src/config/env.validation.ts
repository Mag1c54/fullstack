const REQUIRED_KEYS = [
  'DB_HOST',
  'DB_PORT',
  'DB_USERNAME',
  'DB_PASSWORD',
  'DB_DATABASE',
  'JWT_SECRET',
  'REDIS_HOST',
  'REDIS_PORT',
] as const;

function asString(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  return '';
}

/**
 * Validates environment variables at boot. Failing fast is safer than starting
 * an API with a missing database or a weak signing key.
 */
export function validateEnvironment(config: Record<string, unknown>): Record<string, unknown> {
  const errors: string[] = [];

  for (const key of REQUIRED_KEYS) {
    const value = config[key];
    if (asString(value).trim() === '') {
      errors.push(`${key} is required`);
    }
  }

  const jwtSecret = asString(config.JWT_SECRET);
  if (jwtSecret.length > 0 && jwtSecret.length < 16) {
    errors.push('JWT_SECRET must be at least 16 characters long');
  }

  const nodeEnv = asString(config.NODE_ENV) || 'development';
  if (nodeEnv === 'production' && jwtSecret.startsWith('change-me')) {
    errors.push('JWT_SECRET must be changed before running in production');
  }

  const port = Number(config.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    errors.push('PORT must be an integer between 1 and 65535');
  }

  const dbPort = Number(config.DB_PORT);
  if (!Number.isInteger(dbPort) || dbPort < 1 || dbPort > 65_535) {
    errors.push('DB_PORT must be an integer between 1 and 65535');
  }

  const jwtExpiresIn = Number(config.JWT_EXPIRES_IN_SECONDS ?? 3600);
  if (!Number.isInteger(jwtExpiresIn) || jwtExpiresIn <= 0) {
    errors.push('JWT_EXPIRES_IN_SECONDS must be a positive integer');
  }

  const jwtRefreshExpiresIn = Number(config.JWT_REFRESH_EXPIRES_IN_SECONDS ?? 604800);
  if (!Number.isInteger(jwtRefreshExpiresIn) || jwtRefreshExpiresIn <= 0) {
    errors.push('JWT_REFRESH_EXPIRES_IN_SECONDS must be a positive integer');
  }

  const redisPort = Number(config.REDIS_PORT ?? 6379);
  if (!Number.isInteger(redisPort) || redisPort < 1 || redisPort > 65_535) {
    errors.push('REDIS_PORT must be an integer between 1 and 65535');
  }

  if (errors.length > 0) {
    throw new Error(`Environment validation failed:\n- ${errors.join('\n- ')}`);
  }

  return {
    ...config,
    PORT: port,
    DB_PORT: dbPort,
    REDIS_PORT: redisPort,
    JWT_EXPIRES_IN_SECONDS: jwtExpiresIn,
    JWT_REFRESH_EXPIRES_IN_SECONDS: jwtRefreshExpiresIn,
  };
}
