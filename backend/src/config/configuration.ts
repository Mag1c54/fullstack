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
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export interface AppConfiguration {
  app: {
    name: string;
    port: number;
    nodeEnv: string;
    corsOrigins: string[];
    apiDocsPath: string;
  };
  database: {
    host: string;
    port: number;
    username: string;
    password: string;
    database: string;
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
}

export const configuration = (): AppConfiguration => ({
  app: {
    name: process.env.APP_NAME ?? 'Fullstack API',
    port: toNumber(process.env.PORT, 3000),
    nodeEnv: process.env.NODE_ENV ?? 'development',
    corsOrigins: (process.env.CORS_ORIGIN ?? '*')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    apiDocsPath: process.env.API_DOCS_PATH ?? 'api/docs',
  },
  database: {
    host: process.env.DB_HOST ?? 'localhost',
    port: toNumber(process.env.DB_PORT, 5432),
    username: process.env.DB_USERNAME ?? 'postgres',
    password: process.env.DB_PASSWORD ?? 'postgres',
    database: process.env.DB_DATABASE ?? 'nestdb',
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
});
