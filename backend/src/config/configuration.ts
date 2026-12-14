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
  };
  throttle: {
    ttlMilliseconds: number;
    limit: number;
  };
  logging: {
    requests: boolean;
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
    synchronize: toBoolean(process.env.DB_SYNCHRONIZE, process.env.NODE_ENV !== 'production'),
    logging: toBoolean(process.env.DB_LOGGING, false),
  },
  jwt: {
    secret: process.env.JWT_SECRET ?? '',
    expiresInSeconds: toNumber(process.env.JWT_EXPIRES_IN_SECONDS, 3600),
  },
  throttle: {
    ttlMilliseconds: toNumber(process.env.THROTTLE_TTL_MS, 60_000),
    limit: toNumber(process.env.THROTTLE_LIMIT, 100),
  },
  logging: {
    requests: toBoolean(process.env.LOG_REQUESTS, true),
  },
});
