import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AuthAppModule } from '../../apps/auth-service/src/app.module.js';
import { SeedService } from '../../apps/auth-service/src/database/seeds/seed.service.js';
import { configureApp } from '../../libs/common/src/bootstrap/configure-app.js';
import { RedisService } from '../../libs/common/src/redis/redis.service.js';

export async function createTestApp(): Promise<INestApplication> {
  const moduleFixture = await Test.createTestingModule({
    imports: [AuthAppModule],
  }).compile();

  const app = moduleFixture.createNestApplication({ logger: false });
  const configService = app.get(ConfigService);
  await configureApp(app, configService, {
    websockets: true,
    swagger: true,
  });
  await app.init();

  const dataSource = app.get(DataSource);
  await resetDatabase(dataSource);
  const redisService = app.get(RedisService);
  await Promise.all([
    redisService.delByPrefix('rate-limit:login:'),
    redisService.delByPrefix('rate-limit:password-reset:'),
    redisService.delByPrefix('refresh-token:user:'),
    redisService.delByPrefix('password-reset:'),
    redisService.delByPrefix('password-reset-attempts:'),
  ]);
  await app.get(SeedService).run();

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
