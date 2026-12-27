const toBoolean = (
  value: string | number | boolean | null | undefined,
  fallback: boolean,
): boolean => {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  if (typeof value === 'boolean') {
    return value;
  }

  return ['true', '1', 'yes', 'on'].includes(String(value).toLowerCase());
};

const toNumber = (value: unknown, fallback: number): number => {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const toList = (value: string | undefined, fallback: string[]): string[] =>
  (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .concat(value === undefined ? fallback : []);

export interface AppConfiguration {
  app: {
    name: string;
    port: number;
    nodeEnv: string;
    corsOrigins: string[];
    apiDocsPath: string;
    trustProxy: number;
    publicApiUrl: string;
  };
  ports: {
    gateway: number;
    auth: number;
    employee: number;
    task: number;
    notification: number;
    report: number;
    employeeGrpc: number;
  };
  services: {
    authUrl: string;
    employeeUrl: string;
    taskUrl: string;
    notificationUrl: string;
    reportUrl: string;
    employeeGrpcUrl: string;
    employeeGrpcDeadlineMs: number;
    requestTimeoutMs: number;
  };
  security: {
    internalApiKey: string;
  };
  database: {
    host: string;
    port: number;
    username: string;
    password: string;
    database: string;
    authDatabase: string;
    employeeDatabase: string;
    taskDatabase: string;
    notificationDatabase: string;
    reportDatabase: string;
    synchronize: boolean;
    logging: boolean;
  };
  jwt: {
    secret: string;
    expiresInSeconds: number;
    refreshExpiresInSeconds: number;
  };
  throttle: {
    ttlMilliseconds: number;
    limit: number;
  };
  logging: {
    requests: boolean;
    elasticsearch: {
      enabled: boolean;
      url: string;
      index: string;
      flushIntervalMs: number;
      batchSize: number;
    };
  };
  redis: {
    host: string;
    port: number;
    password?: string;
    db: number;
  };
  s3: {
    endpoint?: string;
    region: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey: string;
    publicBaseUrl?: string;
    forcePathStyle: boolean;
  };
  kafka: {
    enabled: boolean;
    brokers: string[];
    clientId: string;
    groupId: string;
  };
  notification: {
    retryDelaysMs: number[];
    idempotencyTtlSeconds: number;
  };
  outbox: {
    enabled: boolean;
    pollIntervalMs: number;
    batchSize: number;
    leaseMs: number;
  };
  mail: {
    transport: 'smtp' | 'log';
    host: string;
    port: number;
    user?: string;
    password?: string;
    from: string;
    replyTo?: string;
    publicAppUrl: string;
    unsubscribeSecret: string;
    batchSize: number;
    rateLimitPerSecond: number;
    maxRecipients: number;
    testRateLimitPerHour: number;
    transactionalRateLimitPerHour: number;
  };
  sms: {
    provider: 'smsru' | 'mock';
    smsruApiId?: string;
    smsruFrom?: string;
    senderName: string;
    rateLimitPerSecond: number;
    dailyLimit: number;
    testMode: boolean;
    maxRecipients: number;
    testRateLimitPerHour: number;
    transactionalRateLimitPerHour: number;
  };
  otp: {
    ttlSeconds: number;
    length: number;
    maxAttempts: number;
    resendCooldownSeconds: number;
    rateLimitMax: number;
    rateLimitWindowSeconds: number;
    hmacSecret: string;
    mfaEncryptionKey: string;
    challengeTtlSeconds: number;
    totpIssuer: string;
  };
  oauth: {
    frontendUrl: string;
    stateTtlSeconds: number;
    codeTtlSeconds: number;
    google: {
      enabled: boolean;
      clientId: string;
      clientSecret: string;
      redirectUri: string;
    };
    yandex: {
      enabled: boolean;
      clientId: string;
      clientSecret: string;
      redirectUri: string;
    };
  };
  payments: {
    provider: 'yookassa' | 'mock';
    yookassaShopId: string;
    yookassaSecretKey: string;
    returnUrl: string;
    yookassaApiUrl: string;
    webhookSecret: string;
  };
  webhooks: {
    encryptionKey: string;
    incomingSecret: string;
    incomingSecrets: Record<string, string>;
    timestampToleranceSeconds: number;
    maxAttempts: number;
    allowHttp: boolean;
    allowPrivateHosts: boolean;
    timeoutMs: number;
  };
  reports: {
    storageDir: string;
    maxRows: number;
    presignTtlSeconds: number;
    retentionDays: number;
  };
}

function resolveSecret(value: string | undefined, fallback: string): string {
  if (value && value.trim().length > 0) {
    return value.trim();
  }
  return fallback;
}

export const configuration = (): AppConfiguration => ({
  app: {
    name: process.env.APP_NAME ?? 'Fullstack API',
    port: toNumber(process.env.PORT, 3010),
    nodeEnv: process.env.NODE_ENV ?? 'development',
    corsOrigins: toList(process.env.CORS_ORIGIN ?? '*', []),
    apiDocsPath: process.env.API_DOCS_PATH ?? 'api/docs',
    trustProxy: Math.max(0, Math.floor(toNumber(process.env.TRUST_PROXY, 0))),
    publicApiUrl: (
      process.env.PUBLIC_API_URL ?? 'http://localhost:3010'
    ).replace(/\/+$/, ''),
  },
  ports: {
    gateway: toNumber(process.env.API_GATEWAY_PORT, 3010),
    auth: toNumber(process.env.AUTH_SERVICE_PORT, 3003),
    employee: toNumber(process.env.EMPLOYEE_SERVICE_PORT, 3002),
    task: toNumber(process.env.TASK_SERVICE_PORT, 3004),
    notification: toNumber(process.env.NOTIFICATION_SERVICE_PORT, 3005),
    report: toNumber(process.env.REPORT_SERVICE_PORT, 3006),
    employeeGrpc: toNumber(process.env.EMPLOYEE_GRPC_PORT, 50051),
  },
  services: {
    authUrl: process.env.AUTH_SERVICE_URL ?? 'http://localhost:3003',
    employeeUrl: process.env.EMPLOYEE_SERVICE_URL ?? 'http://localhost:3002',
    taskUrl: process.env.TASK_SERVICE_URL ?? 'http://localhost:3004',
    notificationUrl:
      process.env.NOTIFICATION_SERVICE_URL ?? 'http://localhost:3005',
    reportUrl: process.env.REPORT_SERVICE_URL ?? 'http://localhost:3006',
    employeeGrpcUrl: process.env.EMPLOYEE_GRPC_URL ?? 'localhost:50051',
    employeeGrpcDeadlineMs: toNumber(
      process.env.EMPLOYEE_GRPC_DEADLINE_MS,
      2000,
    ),
    requestTimeoutMs: toNumber(process.env.PROXY_REQUEST_TIMEOUT_MS, 5000),
  },
  security: {
    internalApiKey: process.env.INTERNAL_API_KEY ?? '',
  },
  database: {
    host: process.env.DB_HOST ?? 'localhost',
    port: toNumber(process.env.DB_PORT, 5432),
    username: process.env.DB_USERNAME ?? 'postgres',
    password: process.env.DB_PASSWORD ?? 'postgres',
    database: process.env.DB_DATABASE ?? 'nestdb',
    authDatabase:
      process.env.AUTH_DB_DATABASE || process.env.DB_DATABASE || 'auth_db',
    employeeDatabase:
      process.env.EMPLOYEE_DB_DATABASE ||
      process.env.DB_DATABASE ||
      'employee_db',
    taskDatabase:
      process.env.TASK_DB_DATABASE || process.env.DB_DATABASE || 'task_db',
    notificationDatabase:
      process.env.NOTIFICATION_DB_DATABASE ||
      (process.env.DB_DATABASE &&
      process.env.DB_DATABASE.endsWith('notification_db')
        ? process.env.DB_DATABASE
        : 'notification_db'),
    reportDatabase:
      process.env.REPORT_DB_DATABASE ||
      (process.env.DB_DATABASE && process.env.DB_DATABASE.endsWith('report_db')
        ? process.env.DB_DATABASE
        : 'report_db'),
    synchronize: toBoolean(process.env.DB_SYNCHRONIZE, false),
    logging: toBoolean(process.env.DB_LOGGING, false),
  },
  jwt: {
    secret: process.env.JWT_SECRET ?? '',
    expiresInSeconds: toNumber(process.env.JWT_EXPIRES_IN_SECONDS, 3600),
    refreshExpiresInSeconds: toNumber(
      process.env.JWT_REFRESH_EXPIRES_IN_SECONDS,
      604800,
    ),
  },
  throttle: {
    ttlMilliseconds: toNumber(process.env.THROTTLE_TTL_MS, 60_000),
    limit: toNumber(process.env.THROTTLE_LIMIT, 100),
  },
  logging: {
    requests: toBoolean(process.env.LOG_REQUESTS, true),
    elasticsearch: {
      url: (process.env.ELASTICSEARCH_URL ?? '').trim(),
      index: process.env.ELASTICSEARCH_INDEX?.trim() || 'nestjs-logs',
      enabled: toBoolean(
        process.env.ELASTICSEARCH_ENABLED,
        (process.env.ELASTICSEARCH_URL ?? '').trim().length > 0,
      ),
      flushIntervalMs: toNumber(
        process.env.ELASTICSEARCH_FLUSH_INTERVAL_MS,
        1000,
      ),
      batchSize: toNumber(process.env.ELASTICSEARCH_BATCH_SIZE, 100),
    },
  },
  redis: {
    host: process.env.REDIS_HOST ?? 'localhost',
    port: toNumber(process.env.REDIS_PORT, 6379),
    password: process.env.REDIS_PASSWORD || undefined,
    db: toNumber(process.env.REDIS_DB, 0),
  },
  s3: {
    endpoint: process.env.S3_ENDPOINT || undefined,
    region: process.env.S3_REGION ?? 'us-east-1',
    bucket: process.env.S3_BUCKET ?? '',
    accessKeyId: process.env.S3_ACCESS_KEY ?? '',
    secretAccessKey: process.env.S3_SECRET_KEY ?? '',
    publicBaseUrl: process.env.S3_PUBLIC_BASE_URL || undefined,
    forcePathStyle: toBoolean(process.env.S3_FORCE_PATH_STYLE, true),
  },
  kafka: {
    enabled: toBoolean(
      process.env.KAFKA_ENABLED,
      Boolean(process.env.KAFKA_BROKERS),
    ),
    brokers: toList(process.env.KAFKA_BROKERS, ['localhost:9092']),
    clientId: process.env.KAFKA_CLIENT_ID ?? 'fullstack-service',
    groupId: process.env.KAFKA_GROUP_ID ?? 'notification-service',
  },
  notification: {
    retryDelaysMs: (
      process.env.NOTIFICATION_RETRY_DELAYS_MS ?? '1000,5000,15000'
    )
      .split(',')
      .map((value) => Number(value.trim()))
      .map((value) => (Number.isFinite(value) && value >= 0 ? value : 1000)),
    idempotencyTtlSeconds: toNumber(
      process.env.NOTIFICATION_IDEMPOTENCY_TTL_SECONDS,
      24 * 60 * 60,
    ),
  },
  outbox: {
    enabled: toBoolean(process.env.OUTBOX_ENABLED, true),
    pollIntervalMs: toNumber(process.env.OUTBOX_POLL_INTERVAL_MS, 500),
    batchSize: toNumber(process.env.OUTBOX_BATCH_SIZE, 20),
    leaseMs: toNumber(process.env.OUTBOX_LEASE_MS, 30_000),
  },
  mail: {
    transport: process.env.MAIL_TRANSPORT === 'smtp' ? 'smtp' : 'log',
    host: process.env.MAIL_HOST ?? 'localhost',
    port: toNumber(process.env.MAIL_PORT, 1025),
    user: process.env.MAIL_USER || undefined,
    password: process.env.MAIL_PASSWORD || undefined,
    from: process.env.MAIL_FROM ?? 'Fullstack <no-reply@fullstack.local>',
    replyTo: process.env.MAIL_REPLY_TO || undefined,
    publicAppUrl: (
      process.env.PUBLIC_APP_URL ?? 'http://localhost:5173'
    ).replace(/\/+$/, ''),
    unsubscribeSecret: resolveSecret(
      process.env.EMAIL_UNSUBSCRIBE_SECRET,
      'dev-email-unsubscribe-secret',
    ),
    batchSize: toNumber(process.env.EMAIL_BATCH_SIZE, 50),
    rateLimitPerSecond: toNumber(process.env.EMAIL_RATE_LIMIT_PER_SEC, 10),
    maxRecipients: toNumber(process.env.EMAIL_MAX_RECIPIENTS, 1000),
    testRateLimitPerHour: toNumber(
      process.env.EMAIL_TEST_RATE_LIMIT_PER_HOUR,
      20,
    ),
    transactionalRateLimitPerHour: toNumber(
      process.env.EMAIL_TRANSACTIONAL_RATE_LIMIT_PER_HOUR,
      60,
    ),
  },
  sms: {
    provider: (process.env.SMS_PROVIDER ?? 'mock').trim().toLowerCase() as
      'smsru' | 'mock',
    smsruApiId: process.env.SMSRU_API_ID || undefined,
    smsruFrom: process.env.SMSRU_FROM || undefined,
    senderName: process.env.SMS_SENDER_NAME ?? 'Fullstack',
    rateLimitPerSecond: toNumber(process.env.SMS_RATE_LIMIT_PER_SEC, 5),
    dailyLimit: toNumber(process.env.SMS_DAILY_LIMIT, 1000),
    testMode: toBoolean(process.env.SMS_TEST_MODE, true),
    maxRecipients: toNumber(process.env.SMS_MAX_RECIPIENTS, 1000),
    testRateLimitPerHour: toNumber(
      process.env.SMS_TEST_RATE_LIMIT_PER_HOUR,
      20,
    ),
    transactionalRateLimitPerHour: toNumber(
      process.env.SMS_TRANSACTIONAL_RATE_LIMIT_PER_HOUR,
      60,
    ),
  },
  otp: {
    ttlSeconds: toNumber(process.env.OTP_TTL_SECONDS, 600),
    length: toNumber(process.env.OTP_LENGTH, 6),
    maxAttempts: toNumber(process.env.OTP_MAX_ATTEMPTS, 5),
    resendCooldownSeconds: toNumber(
      process.env.OTP_RESEND_COOLDOWN_SECONDS,
      60,
    ),
    rateLimitMax: toNumber(process.env.OTP_RATE_LIMIT_MAX, 10),
    rateLimitWindowSeconds: toNumber(
      process.env.OTP_RATE_LIMIT_WINDOW_SECONDS,
      900,
    ),
    hmacSecret: resolveSecret(
      process.env.OTP_HMAC_SECRET,
      'dev-otp-hmac-secret-change-me',
    ),
    mfaEncryptionKey: resolveSecret(
      process.env.MFA_ENCRYPTION_KEY,
      'dev-mfa-encryption-key-change-me',
    ),
    challengeTtlSeconds: toNumber(process.env.MFA_CHALLENGE_TTL_SECONDS, 300),
    totpIssuer: process.env.MFA_TOTP_ISSUER ?? 'Fullstack',
  },
  oauth: {
    frontendUrl: (process.env.FRONTEND_URL ?? 'http://localhost:5173').replace(
      /\/+$/,
      '',
    ),
    stateTtlSeconds: toNumber(process.env.OAUTH_STATE_TTL_SECONDS, 600),
    codeTtlSeconds: toNumber(process.env.OAUTH_CODE_TTL_SECONDS, 60),
    google: {
      enabled: Boolean(
        process.env.OAUTH_GOOGLE_CLIENT_ID &&
        process.env.OAUTH_GOOGLE_CLIENT_SECRET,
      ),
      clientId: process.env.OAUTH_GOOGLE_CLIENT_ID ?? '',
      clientSecret: process.env.OAUTH_GOOGLE_CLIENT_SECRET ?? '',
      redirectUri: process.env.OAUTH_GOOGLE_REDIRECT_URI ?? '',
    },
    yandex: {
      enabled: Boolean(
        process.env.OAUTH_YANDEX_CLIENT_ID &&
        process.env.OAUTH_YANDEX_CLIENT_SECRET,
      ),
      clientId: process.env.OAUTH_YANDEX_CLIENT_ID ?? '',
      clientSecret: process.env.OAUTH_YANDEX_CLIENT_SECRET ?? '',
      redirectUri: process.env.OAUTH_YANDEX_REDIRECT_URI ?? '',
    },
  },
  payments: {
    provider: process.env.PAYMENT_PROVIDER === 'yookassa' ? 'yookassa' : 'mock',
    yookassaShopId: process.env.YOOKASSA_SHOP_ID ?? '',
    yookassaSecretKey: process.env.YOOKASSA_SECRET_KEY ?? '',
    returnUrl: process.env.PAYMENT_RETURN_URL ?? 'http://localhost:5173/orders',
    yookassaApiUrl:
      process.env.YOOKASSA_API_URL ?? 'https://api.yookassa.ru/v3',
    webhookSecret: resolveSecret(
      process.env.PAYMENT_WEBHOOK_SECRET,
      'dev-payment-webhook-secret',
    ),
  },
  webhooks: {
    encryptionKey: resolveSecret(
      process.env.WEBHOOK_ENC_KEY,
      'dev-webhook-encryption-key',
    ),
    incomingSecret: resolveSecret(
      process.env.WEBHOOK_INCOMING_SECRET,
      'dev-webhook-incoming-secret',
    ),
    incomingSecrets: Object.fromEntries(
      (process.env.WEBHOOK_INCOMING_SECRETS ?? '')
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
        .map((entry) => {
          const separator = entry.indexOf(':');
          return separator > 0
            ? [entry.slice(0, separator).trim(), entry.slice(separator + 1)]
            : null;
        })
        .filter((pair): pair is [string, string] => pair !== null),
    ),
    timestampToleranceSeconds: toNumber(
      process.env.WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS,
      300,
    ),
    maxAttempts: toNumber(process.env.WEBHOOK_MAX_ATTEMPTS, 5),
    allowHttp: toBoolean(process.env.WEBHOOK_ALLOW_HTTP, false),
    allowPrivateHosts: toBoolean(
      process.env.WEBHOOK_ALLOW_PRIVATE_HOSTS,
      false,
    ),
    timeoutMs: toNumber(process.env.WEBHOOK_TIMEOUT_MS, 10_000),
  },
  reports: {
    storageDir: process.env.REPORT_STORAGE_DIR ?? 'storage/reports',
    maxRows: toNumber(process.env.REPORT_MAX_ROWS, 10_000),
    presignTtlSeconds: toNumber(process.env.REPORT_PRESIGN_TTL_SECONDS, 900),
    retentionDays: toNumber(process.env.REPORT_RETENTION_DAYS, 7),
  },
});
