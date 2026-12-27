const REQUIRED_KEYS = [
  'DB_HOST',
  'DB_PORT',
  'DB_USERNAME',
  'DB_PASSWORD',
  'DB_DATABASE',
  'JWT_SECRET',
  'INTERNAL_API_KEY',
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
  /** Services without a database (api-gateway) skip DB_* checks. */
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

  const internalApiKey = asString(config.INTERNAL_API_KEY);
  if (internalApiKey.length > 0 && internalApiKey.length < 16) {
    errors.push('INTERNAL_API_KEY must be at least 16 characters long');
  }

  const isWeakSecret = (value: string): boolean =>
    value.trim() === '' ||
    value.startsWith('change-me') ||
    value.startsWith('dev-');

  const nodeEnv = asString(config.NODE_ENV) || 'development';
  if (nodeEnv === 'production') {
    if (isWeakSecret(jwtSecret)) {
      errors.push('JWT_SECRET must be changed before running in production');
    }
    if (jwtSecret.length > 0 && jwtSecret.length < 32) {
      errors.push(
        'JWT_SECRET must be at least 32 characters long in production',
      );
    }

    if (isWeakSecret(internalApiKey)) {
      errors.push(
        'INTERNAL_API_KEY must be changed before running in production',
      );
    } else if (internalApiKey.length < 16) {
      errors.push('INTERNAL_API_KEY must be at least 16 characters long');
    }

    const productionSecrets: Array<[string, number]> = [
      ['OTP_HMAC_SECRET', 32],
      ['MFA_ENCRYPTION_KEY', 32],
      ['EMAIL_UNSUBSCRIBE_SECRET', 32],
      ['WEBHOOK_ENC_KEY', 32],
      ['WEBHOOK_INCOMING_SECRET', 32],
    ];
    for (const [key, minLength] of productionSecrets) {
      const value = asString(config[key]);
      if (isWeakSecret(value)) {
        errors.push(`${key} must be set to a strong secret in production`);
      } else if (value.length < minLength) {
        errors.push(
          `${key} must be at least ${minLength} characters long in production`,
        );
      }
    }

    if (asString(config.PAYMENT_PROVIDER) !== 'yookassa') {
      errors.push('PAYMENT_PROVIDER must be set to yookassa in production');
    }
    if (asString(config.YOOKASSA_SHOP_ID).trim() === '') {
      errors.push('YOOKASSA_SHOP_ID is required in production');
    }
    if (asString(config.YOOKASSA_SECRET_KEY).trim() === '') {
      errors.push('YOOKASSA_SECRET_KEY is required in production');
    }

    if (asString(config.SMS_PROVIDER) !== 'smsru') {
      errors.push('SMS_PROVIDER must be set to smsru in production');
    }
    if (asString(config.SMSRU_API_ID).trim() === '') {
      errors.push('SMSRU_API_ID is required in production');
    }
    if (
      !['false', '0', 'no', 'off'].includes(
        asString(config.SMS_TEST_MODE).trim().toLowerCase(),
      )
    ) {
      errors.push('SMS_TEST_MODE must be disabled in production');
    }

    if (asString(config.MAIL_TRANSPORT) !== 'smtp') {
      errors.push('MAIL_TRANSPORT must be set to smtp in production');
    }

    if (
      ['true', '1', 'yes', 'on'].includes(
        asString(config.DB_SYNCHRONIZE).toLowerCase(),
      )
    ) {
      errors.push('DB_SYNCHRONIZE must be disabled in production');
    }
    if (
      ['true', '1', 'yes', 'on'].includes(
        asString(config.WEBHOOK_ALLOW_HTTP).toLowerCase(),
      )
    ) {
      errors.push('WEBHOOK_ALLOW_HTTP must be disabled in production');
    }
    if (
      ['true', '1', 'yes', 'on'].includes(
        asString(config.WEBHOOK_ALLOW_PRIVATE_HOSTS).toLowerCase(),
      )
    ) {
      errors.push('WEBHOOK_ALLOW_PRIVATE_HOSTS must be disabled in production');
    }
    const corsOrigin = asString(config.CORS_ORIGIN).trim();
    if (corsOrigin === '' || corsOrigin === '*') {
      errors.push('CORS_ORIGIN must list explicit origins in production');
    }
  }

  const integerRange = (
    key: string,
    fallback: number,
    min: number,
    max: number,
  ): void => {
    const value = Number(config[key] ?? fallback);
    if (!Number.isInteger(value) || value < min || value > max) {
      errors.push(`${key} must be an integer between ${min} and ${max}`);
    }
  };

  const smsProvider = asString(config.SMS_PROVIDER).trim().toLowerCase();
  if (smsProvider !== '' && smsProvider !== 'mock' && smsProvider !== 'smsru') {
    errors.push('SMS_PROVIDER must be either mock or smsru');
  }

  integerRange('TRUST_PROXY', 0, 0, 10);
  integerRange('OTP_LENGTH', 6, 4, 10);
  integerRange('OTP_TTL_SECONDS', 600, 30, 3600);
  integerRange('OTP_MAX_ATTEMPTS', 5, 1, 20);
  integerRange('OTP_RESEND_COOLDOWN_SECONDS', 60, 0, 3600);
  integerRange('REPORT_MAX_ROWS', 10_000, 1, 50_000);
  integerRange('REPORT_RETENTION_DAYS', 7, 1, 365);
  integerRange('WEBHOOK_TIMEOUT_MS', 10_000, 100, 60_000);
  integerRange('WEBHOOK_MAX_ATTEMPTS', 5, 1, 20);
  integerRange('WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS', 300, 30, 3600);
  integerRange('EMAIL_MAX_RECIPIENTS', 1000, 1, 100_000);
  integerRange('EMAIL_TEST_RATE_LIMIT_PER_HOUR', 20, 1, 10_000);
  integerRange('EMAIL_TRANSACTIONAL_RATE_LIMIT_PER_HOUR', 60, 1, 100_000);
  integerRange('SMS_MAX_RECIPIENTS', 1000, 1, 100_000);
  integerRange('SMS_TEST_RATE_LIMIT_PER_HOUR', 20, 1, 10_000);
  integerRange('SMS_TRANSACTIONAL_RATE_LIMIT_PER_HOUR', 60, 1, 100_000);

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
  validatePort(config.REPORT_SERVICE_PORT, 'REPORT_SERVICE_PORT', 3006, errors);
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
