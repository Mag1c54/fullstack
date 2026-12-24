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

const DATABASE_KEYS: ReadonlySet<string> = new Set([
  'DB_HOST',
  'DB_PORT',
  'DB_USERNAME',
  'DB_PASSWORD',
  'DB_DATABASE',
]);

export interface EnvironmentValidationOptions {
  /** Services without a database (api-gateway, notification-service) skip DB_* checks. */
  requireDatabase?: boolean;
}

function asString(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  return '';
}

function validatePort(
  value: unknown,
  key: string,
  fallback: number,
  errors: string[],
): number {
  const port = Number(value ?? fallback);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    errors.push(`${key} must be an integer between 1 and 65535`);
  }
  return port;
}

/**
 * Validates environment variables at boot. Failing fast is safer than starting
 * an API with a missing database or a weak signing key.
 */
export function validateEnvironment(
  config: Record<string, unknown>,
  options: EnvironmentValidationOptions = {},
): Record<string, unknown> {
  const errors: string[] = [];
  const requiredKeys =
    options.requireDatabase === false
      ? REQUIRED_KEYS.filter((key) => !DATABASE_KEYS.has(key))
      : REQUIRED_KEYS;

  for (const key of requiredKeys) {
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
  if (nodeEnv === 'production') {
    if (jwtSecret.startsWith('change-me')) {
      errors.push('JWT_SECRET must be changed before running in production');
    }
    if (jwtSecret.length > 0 && jwtSecret.length < 32) {
      errors.push(
        'JWT_SECRET must be at least 32 characters long in production',
      );
    }

    const internalApiKey = asString(config.INTERNAL_API_KEY);
    if (internalApiKey.trim() === '') {
      errors.push('INTERNAL_API_KEY is required in production');
    } else if (internalApiKey.startsWith('change-me')) {
      errors.push(
        'INTERNAL_API_KEY must be changed before running in production',
      );
    } else if (internalApiKey.length < 16) {
      errors.push('INTERNAL_API_KEY must be at least 16 characters long');
    }
  }

  const port = validatePort(config.PORT, 'PORT', 3010, errors);
  const dbPort = validatePort(config.DB_PORT, 'DB_PORT', 5432, errors);
  const redisPort = validatePort(config.REDIS_PORT, 'REDIS_PORT', 6379, errors);
  validatePort(config.API_GATEWAY_PORT, 'API_GATEWAY_PORT', 3010, errors);
  validatePort(config.AUTH_SERVICE_PORT, 'AUTH_SERVICE_PORT', 3003, errors);
  validatePort(
    config.EMPLOYEE_SERVICE_PORT,
    'EMPLOYEE_SERVICE_PORT',
    3002,
    errors,
  );
  validatePort(config.TASK_SERVICE_PORT, 'TASK_SERVICE_PORT', 3004, errors);
  validatePort(
    config.NOTIFICATION_SERVICE_PORT,
    'NOTIFICATION_SERVICE_PORT',
    3005,
    errors,
  );
  validatePort(config.EMPLOYEE_GRPC_PORT, 'EMPLOYEE_GRPC_PORT', 50051, errors);

  const jwtExpiresIn = Number(config.JWT_EXPIRES_IN_SECONDS ?? 3600);
  if (!Number.isInteger(jwtExpiresIn) || jwtExpiresIn <= 0) {
    errors.push('JWT_EXPIRES_IN_SECONDS must be a positive integer');
  }

  const jwtRefreshExpiresIn = Number(
    config.JWT_REFRESH_EXPIRES_IN_SECONDS ?? 604800,
  );
  if (!Number.isInteger(jwtRefreshExpiresIn) || jwtRefreshExpiresIn <= 0) {
    errors.push('JWT_REFRESH_EXPIRES_IN_SECONDS must be a positive integer');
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
