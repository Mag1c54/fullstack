import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AuthAppModule } from '../../apps/auth-service/src/app.module.js';
import { SeedService } from '../../apps/auth-service/src/database/seeds/seed.service.js';
import { NotificationClient } from '../../apps/auth-service/src/otp/notification.client.js';
import { NotificationAppModule } from '../../apps/notification-service/src/app.module.js';
import { ReportAppModule } from '../../apps/report-service/src/app.module.js';
import { ReportDataClient } from '../../apps/report-service/src/reports/report-data.client.js';
import { configureApp } from '../../libs/common/src/bootstrap/configure-app.js';
import { RedisService } from '../../libs/common/src/redis/redis.service.js';

const AUTH_REDIS_PREFIXES = [
  'rate-limit:login:',
  'rate-limit:password-reset:',
  'refresh-token:user:',
  'password-reset:',
  'password-reset-attempts:',
  'otp:',
  'mfa:',
  'oauth:',
];

const NOTIFICATION_REDIS_PREFIXES = [
  'email:',
  'sms:',
  'webhook:',
  'notification:',
];

export async function createTestApp(): Promise<INestApplication> {
  const moduleFixture = await Test.createTestingModule({
    imports: [AuthAppModule],
  })
    .overrideProvider(NotificationClient)
    .useValue({
      sendEmail: async () => undefined,
      sendSms: async () => undefined,
    })
    .compile();

  const app = moduleFixture.createNestApplication({
    logger: false,
    rawBody: true,
  });
  const configService = app.get(ConfigService);
  await configureApp(app, configService, {
    websockets: true,
    swagger: true,
  });
  await app.init();

  const dataSource = app.get(DataSource);
  await resetDatabase(dataSource);
  const redisService = app.get(RedisService);
  await Promise.all(
    AUTH_REDIS_PREFIXES.map((prefix) => redisService.delByPrefix(prefix)),
  );
  await app.get(SeedService).run();

  return app;
}

export async function createNotificationTestApp(): Promise<INestApplication> {
  const moduleFixture = await Test.createTestingModule({
    imports: [NotificationAppModule],
  }).compile();

  const app = moduleFixture.createNestApplication({
    logger: false,
    rawBody: true,
  });
  const configService = app.get(ConfigService);
  await configureApp(app, configService, {
    websockets: false,
    swagger: false,
  });
  await app.init();

  const dataSource = app.get(DataSource);
  await resetDatabase(dataSource);
  const redisService = app.get(RedisService);
  await Promise.all(
    NOTIFICATION_REDIS_PREFIXES.map((prefix) =>
      redisService.delByPrefix(prefix),
    ),
  );

  return app;
}

export async function createReportTestApp(dataClient: {
  fetchRows: (
    type: string,
    params: Record<string, unknown>,
    maxRows: number,
  ) => Promise<Record<string, unknown>[]>;
}): Promise<INestApplication> {
  const moduleFixture = await Test.createTestingModule({
    imports: [ReportAppModule],
  })
    .overrideProvider(ReportDataClient)
    .useValue(dataClient)
    .compile();

  const app = moduleFixture.createNestApplication({
    logger: false,
    rawBody: true,
  });
  const configService = app.get(ConfigService);
  await configureApp(app, configService, {
    websockets: false,
    swagger: false,
  });
  await app.init();

  const dataSource = app.get(DataSource);
  await resetDatabase(dataSource);
  const redisService = app.get(RedisService);
  await redisService.delByPrefix('report:');

  return app;
}

/**
 * Clears every table so each spec file starts from the seeded state. The
 * schema itself is built once by the global setup, which avoids running
 * TypeORM's concurrent schema queries in every worker.
 */
export async function resetDatabase(dataSource: DataSource): Promise<void> {
  const rows: Array<{ tablename: string }> = await dataSource.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
  );

  if (rows.length === 0) {
    return;
  }

  const tables = rows.map((row) => `"${row.tablename}"`).join(', ');
  await dataSource.query(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
}

export async function closeTestApp(app: INestApplication): Promise<void> {
  await app.close();
}

export async function login(
  app: INestApplication,
  email: string,
  password: string,
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .send({ email, password })
    .expect(200);

  return response.body.accessToken as string;
}

export function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

export function trustedUser(
  userId: number,
  role = 'user',
): Record<string, string> {
  return {
    'x-user-id': String(userId),
    'x-user-role': role,
  };
}
