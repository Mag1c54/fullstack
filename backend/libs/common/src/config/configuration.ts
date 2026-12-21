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
  };
  ports: {
    gateway: number;
    auth: number;
    employee: number;
    task: number;
    notification: number;
    employeeGrpc: number;
  };
  services: {
    authUrl: string;
    employeeUrl: string;
    taskUrl: string;
    notificationUrl: string;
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
}

export const configuration = (): AppConfiguration => ({
  app: {
    name: process.env.APP_NAME ?? 'Fullstack API',
    port: toNumber(process.env.PORT, 3010),
    nodeEnv: process.env.NODE_ENV ?? 'development',
    corsOrigins: toList(process.env.CORS_ORIGIN ?? '*', []),
    apiDocsPath: process.env.API_DOCS_PATH ?? 'api/docs',
  },
  ports: {
    gateway: toNumber(process.env.API_GATEWAY_PORT, 3010),
    auth: toNumber(process.env.AUTH_SERVICE_PORT, 3003),
    employee: toNumber(process.env.EMPLOYEE_SERVICE_PORT, 3002),
    task: toNumber(process.env.TASK_SERVICE_PORT, 3004),
    notification: toNumber(process.env.NOTIFICATION_SERVICE_PORT, 3005),
    employeeGrpc: toNumber(process.env.EMPLOYEE_GRPC_PORT, 50051),
  },
  services: {
    authUrl: process.env.AUTH_SERVICE_URL ?? 'http://localhost:3003',
    employeeUrl: process.env.EMPLOYEE_SERVICE_URL ?? 'http://localhost:3002',
    taskUrl: process.env.TASK_SERVICE_URL ?? 'http://localhost:3004',
    notificationUrl: process.env.NOTIFICATION_SERVICE_URL ?? 'http://localhost:3005',
    employeeGrpcUrl: process.env.EMPLOYEE_GRPC_URL ?? 'localhost:50051',
    employeeGrpcDeadlineMs: toNumber(process.env.EMPLOYEE_GRPC_DEADLINE_MS, 2000),
    requestTimeoutMs: toNumber(process.env.PROXY_REQUEST_TIMEOUT_MS, 5000),
  },
  security: {
    internalApiKey:
      process.env.INTERNAL_API_KEY ?? 'change-me-internal-api-key-at-least-16-chars',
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
      process.env.EMPLOYEE_DB_DATABASE || process.env.DB_DATABASE || 'employee_db',
    taskDatabase: process.env.TASK_DB_DATABASE || process.env.DB_DATABASE || 'task_db',
    synchronize: toBoolean(
      process.env.DB_SYNCHRONIZE,
      process.env.NODE_ENV !== 'production',
    ),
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
      flushIntervalMs: toNumber(process.env.ELASTICSEARCH_FLUSH_INTERVAL_MS, 1000),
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
    enabled: toBoolean(process.env.KAFKA_ENABLED, Boolean(process.env.KAFKA_BROKERS)),
    brokers: toList(process.env.KAFKA_BROKERS, ['localhost:9092']),
    clientId: process.env.KAFKA_CLIENT_ID ?? 'fullstack-service',
    groupId: process.env.KAFKA_GROUP_ID ?? 'notification-service',
  },
  notification: {
    retryDelaysMs: (process.env.NOTIFICATION_RETRY_DELAYS_MS ?? '1000,5000,15000')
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
});

