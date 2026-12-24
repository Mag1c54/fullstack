import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { RedisService } from '../libs/common/src/redis/redis.service.js';
import {
  bearer,
  closeTestApp,
  createTestApp,
  login,
} from './utils/test-app.js';

describe('Authentication, roles and users (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let userToken: string;
  let adminId: number;

  beforeAll(async () => {
    app = await createTestApp();
    adminToken = await login(app, 'admin@example.com', 'Admin123!');
    userToken = await login(app, 'user@example.com', 'User123!');

    const me = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set(bearer(adminToken))
      .expect(200);
    adminId = me.body.data.id;
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  it('registers a user, hashes the password and returns a token', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'New Person',
        email: 'New-User@Example.com',
        password: 'StrongPass1',
      })
      .expect(201);

    expect(response.body.accessToken).toEqual(expect.any(String));
    expect(response.body.tokenType).toBe('Bearer');
    expect(response.body.expiresIn).toBe(3600);
    expect(response.body.user).toMatchObject({
      name: 'New Person',
      email: 'new-user@example.com',
      role: 'user',
    });
    expect(response.body.user.passwordHash).toBeUndefined();
  });

  it('rejects a duplicate email with 409', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'New Person',
        email: 'new-user@example.com',
        password: 'StrongPass1',
      })
      .expect(409);

    expect(response.body).toMatchObject({
      statusCode: 409,
      error: 'Conflict',
      path: '/api/v1/auth/register',
    });
  });

  it('returns a unified validation error for a weak payload', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'X',
        email: 'not-an-email',
        password: '123',
        extra: 'nope',
      })
      .expect(400);

    expect(response.body).toMatchObject({
      statusCode: 400,
      error: 'Validation Failed',
      path: '/api/v1/auth/register',
    });
    expect(Array.isArray(response.body.message)).toBe(true);
    expect(response.body.message.join(' ')).toContain('email');
  });

  it('logs in with valid credentials and rejects a wrong password', async () => {
    const success = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'Admin123!' })
      .expect(200);

    expect(success.body.user.email).toBe('admin@example.com');
    expect(success.body.user.passwordHash).toBeUndefined();

    const failure = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'WrongPass1' })
      .expect(401);

    expect(failure.body.message).toBe('Invalid email or password');
  });

  it('requires a valid bearer token on protected routes', async () => {
    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set(bearer('not-a-real-token'))
      .expect(401);
  });

  it('returns the current user from the token', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set(bearer(userToken))
      .expect(200);

    expect(response.body.data).toMatchObject({
      email: 'user@example.com',
      role: 'user',
    });
  });

  it('enforces role-based access', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/products')
      .set(bearer(userToken))
      .send({
        sku: 'NOPE-001',
        name: 'Should not exist',
        price: 10,
        stock: 1,
        category: 'other',
      })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/users')
      .set(bearer(userToken))
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set(bearer(userToken))
      .expect(403);
  });

  it('lists users with pagination, filtering, search and sorting (admin)', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/users?page=1&limit=2&role=user&sortBy=email&order=asc')
      .set(bearer(adminToken))
      .expect(200);

    expect(response.body.data).toHaveLength(2);
    expect(response.body.meta).toMatchObject({ page: 1, limit: 2 });
    expect(response.body.meta.total).toBeGreaterThanOrEqual(2);
    expect(
      response.body.data.every(
        (user: { role: string }) => user.role === 'user',
      ),
    ).toBe(true);

    const search = await request(app.getHttpServer())
      .get('/api/v1/users?search=customer2')
      .set(bearer(adminToken))
      .expect(200);

    expect(search.body.data).toHaveLength(1);
    expect(search.body.data[0].email).toBe('customer2@example.com');
    expect(search.body.data[0].passwordHash).toBeUndefined();
  });

  it('lets an admin create, update and deactivate a user', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set(bearer(adminToken))
      .send({
        name: 'QA Manager',
        email: 'qa-manager@example.com',
        password: 'Manager123!',
        role: 'manager',
      })
      .expect(201);

    expect(created.body.data).toMatchObject({
      role: 'manager',
      isActive: true,
    });

    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/users/${created.body.data.id}`)
      .set(bearer(adminToken))
      .send({ name: 'QA Manager Updated', role: 'user' })
      .expect(200);

    expect(updated.body.data).toMatchObject({
      name: 'QA Manager Updated',
      role: 'user',
    });

    const deactivated = await request(app.getHttpServer())
      .delete(`/api/v1/users/${created.body.data.id}`)
      .set(bearer(adminToken))
      .expect(200);

    expect(deactivated.body.data.isActive).toBe(false);

    const loginAttempt = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'qa-manager@example.com', password: 'Manager123!' })
      .expect(401);

    expect(loginAttempt.body.message).toBe('This account is disabled');
  });

  it('prevents an admin from deactivating their own account', async () => {
    const response = await request(app.getHttpServer())
      .delete(`/api/v1/users/${adminId}`)
      .set(bearer(adminToken))
      .expect(400);

    expect(response.body.message).toContain(
      'cannot deactivate your own account',
    );

    const patchResponse = await request(app.getHttpServer())
      .patch(`/api/v1/users/${adminId}`)
      .set(bearer(adminToken))
      .send({ isActive: false })
      .expect(400);

    expect(patchResponse.body.message).toContain(
      'cannot deactivate your own account',
    );
  });

  it('revokes refresh tokens when an admin changes a user password', async () => {
    await app.get(RedisService).delByPrefix('rate-limit:login:');

    const created = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set(bearer(adminToken))
      .send({
        name: 'Session User',
        email: 'session-user@example.com',
        password: 'StrongPass1',
        role: 'user',
      })
      .expect(201);

    const loginResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'session-user@example.com', password: 'StrongPass1' })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/users/${created.body.data.id}`)
      .set(bearer(adminToken))
      .send({ password: 'NewStrongPass1' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: loginResponse.body.refreshToken })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'session-user@example.com', password: 'NewStrongPass1' })
      .expect(200);
  });

  it('locks a password reset code after repeated invalid attempts', async () => {
    const forgot = await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'user@example.com' })
      .expect(200);

    expect(forgot.body.devCode).toMatch(/^\d{6}$/);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app.getHttpServer())
        .post('/api/v1/auth/reset-password')
        .send({
          email: 'user@example.com',
          code: '000001',
          newPassword: 'NewStrongPass1',
        })
        .expect(400);
    }

    await request(app.getHttpServer())
      .post('/api/v1/auth/reset-password')
      .send({
        email: 'user@example.com',
        code: forgot.body.devCode,
        newPassword: 'NewStrongPass1',
      })
      .expect(400);
  });

  it('updates the current user profile', async () => {
    const response = await request(app.getHttpServer())
      .patch('/api/v1/users/me')
      .set(bearer(userToken))
      .send({ name: 'Demo Customer Updated' })
      .expect(200);

    expect(response.body.data.name).toBe('Demo Customer Updated');
  });

  it('records important auth and admin events in audit logs', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/audit-logs?limit=100&sortBy=createdAt&order=desc')
      .set(bearer(adminToken))
      .expect(200);

    const actions = response.body.data.map(
      (entry: { action: string }) => entry.action,
    );
    expect(actions).toEqual(
      expect.arrayContaining([
        'auth.registered',
        'auth.login',
        'auth.login.failed',
        'user.created',
        'user.updated',
        'user.deactivated',
        'user.profile_updated',
      ]),
    );
    expect(response.body.meta.total).toBeGreaterThan(0);
  });
});
