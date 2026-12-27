import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { createServer, request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApiGatewayModule } from '../apps/api-gateway/src/app.module.js';
import { configureApp } from '../libs/common/src/bootstrap/configure-app.js';

interface EchoBody {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
}

function readBody(
  request: import('node:http').IncomingMessage,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

describe('API Gateway proxy (e2e)', () => {
  let app: INestApplication;
  let upstream: Server;
  let upstreamUrl: string;
  let gatewayPort: number;
  let healthDown = false;
  const previousEnv: Record<string, string | undefined> = {};

  function rawGetPath(path: string): Promise<{ status: number; body: string }> {
    return new Promise((resolve, reject) => {
      const req = httpRequest(
        {
          host: '127.0.0.1',
          port: gatewayPort,
          method: 'GET',
          path,
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () =>
            resolve({
              status: res.statusCode ?? 0,
              body: Buffer.concat(chunks).toString('utf8'),
            }),
          );
          res.on('error', reject);
        },
      );
      req.on('error', reject);
      req.end();
    });
  }

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      void (async () => {
        const raw = await readBody(req);
        const url = req.url ?? '/';

        if (url.startsWith('/health')) {
          res.writeHead(healthDown ? 503 : 200, {
            'content-type': 'application/json',
          });
          res.end(JSON.stringify({ status: healthDown ? 'error' : 'ok' }));
          return;
        }

        if (url.startsWith('/api/v1/notifications/down')) {
          req.socket.destroy();
          return;
        }

        let parsedBody: unknown = raw;
        const contentType = String(req.headers['content-type'] ?? '');
        if (raw && contentType.includes('application/json')) {
          try {
            parsedBody = JSON.parse(raw);
          } catch {
            parsedBody = raw;
          }
        }

        if (url.startsWith('/api/v1/orders/conflict')) {
          res.writeHead(409, {
            'content-type': 'application/json',
            'x-upstream-status': 'conflict',
          });
          res.end(
            JSON.stringify({
              statusCode: 409,
              error: 'Conflict',
              message: 'Order already processed',
              requestId: 'upstream-request',
            }),
          );
          return;
        }

        if (url.startsWith('/api/v1/auth/unauthorized')) {
          res.writeHead(401, { 'content-type': 'application/json' });
          res.end(
            JSON.stringify({
              statusCode: 401,
              error: 'Unauthorized',
              message: 'The access token is invalid or has expired',
            }),
          );
          return;
        }

        const payload: EchoBody = {
          method: req.method ?? 'GET',
          url,
          headers: req.headers,
          body: parsedBody,
        };
        res.writeHead(201, {
          'content-type': 'application/json',
          'x-upstream': 'echo',
        });
        res.end(JSON.stringify(payload));
      })().catch(() => {
        if (!res.headersSent) {
          res.writeHead(500);
        }
        res.end();
      });
    });

    await new Promise<void>((resolve) => {
      upstream.listen(0, '127.0.0.1', () => resolve());
    });
    const address = upstream.address() as AddressInfo;
    upstreamUrl = `http://127.0.0.1:${address.port}`;

    const keys = [
      'AUTH_SERVICE_URL',
      'EMPLOYEE_SERVICE_URL',
      'TASK_SERVICE_URL',
      'NOTIFICATION_SERVICE_URL',
      'REPORT_SERVICE_URL',
    ];
    for (const key of keys) {
      previousEnv[key] = process.env[key];
      process.env[key] = upstreamUrl;
    }

    const moduleFixture = await Test.createTestingModule({
      imports: [ApiGatewayModule],
    }).compile();

    app = moduleFixture.createNestApplication({ logger: false, rawBody: true });
    await configureApp(app, app.get(ConfigService), {
      globalPrefix: null,
      versioning: false,
      swagger: false,
    });
    await app.init();
    await app.listen(0, '127.0.0.1');
    gatewayPort = (app.getHttpServer().address() as AddressInfo).port;
  });

  afterAll(async () => {
    await app.close();
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it('returns gateway metadata for GET /', async () => {
    const response = await request(app.getHttpServer()).get('/').expect(200);

    expect(response.body).toMatchObject({
      name: 'Fullstack API',
      documentation: '/api/docs',
      versions: ['v1', 'v2'],
    });
    expect(response.body.services).toMatchObject({
      auth: upstreamUrl,
      employee: upstreamUrl,
      task: upstreamUrl,
      notification: upstreamUrl,
      report: upstreamUrl,
    });
  });

  it('proxies body, status and custom headers from downstream services', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/echo?foo=bar')
      .set('x-client-header', 'kept')
      .send({ hello: 'world' })
      .expect(201);

    expect(response.headers['x-upstream']).toBe('echo');
    expect(response.body).toMatchObject({
      method: 'POST',
      url: '/api/v1/auth/echo?foo=bar',
      body: { hello: 'world' },
    });
    expect(response.body.headers['x-client-header']).toBe('kept');
  });

  it('passes 401 and 409 responses through unchanged', async () => {
    const unauthorized = await request(app.getHttpServer())
      .get('/api/v1/auth/unauthorized')
      .expect(401);
    expect(unauthorized.body).toEqual({
      statusCode: 401,
      error: 'Unauthorized',
      message: 'The access token is invalid or has expired',
    });

    const conflict = await request(app.getHttpServer())
      .post('/api/v1/orders/conflict')
      .send({ id: 1 })
      .expect(409);
    expect(conflict.headers['x-upstream-status']).toBe('conflict');
    expect(conflict.body).toEqual({
      statusCode: 409,
      error: 'Conflict',
      message: 'Order already processed',
      requestId: 'upstream-request',
    });
  });

  it('strips spoofed identity headers and injects verified JWT identity', async () => {
    const anonymous = await request(app.getHttpServer())
      .get('/api/v1/tasks/echo')
      .set('x-user-id', '999')
      .set('x-user-role', 'admin')
      .set('x-user-email', 'attacker@example.com')
      .set('x-internal-token', 'spoofed-token')
      .set('x-forwarded-for', '203.0.113.10')
      .set('x-real-ip', '203.0.113.10')
      .set('forwarded', 'for=203.0.113.10')
      .set('x-trace-id', 'trace-from-client')
      .expect(201);

    expect(anonymous.body.headers['x-user-id']).toBeUndefined();
    expect(anonymous.body.headers['x-user-role']).toBeUndefined();
    expect(anonymous.body.headers['x-user-email']).toBeUndefined();
    expect(anonymous.body.headers['x-internal-token']).toBeUndefined();
    expect(anonymous.body.headers['x-forwarded-for']).toBe('127.0.0.1');
    expect(anonymous.body.headers['x-real-ip']).toBeUndefined();
    expect(anonymous.body.headers.forwarded).toBeUndefined();
    expect(anonymous.body.headers['x-trace-id']).toBe('trace-from-client');
    expect(anonymous.headers['x-trace-id']).toBe('trace-from-client');

    const secret = process.env.JWT_SECRET ?? '';
    const token = await new JwtService({ secret }).signAsync({
      sub: '42',
      email: 'manager@example.com',
      name: 'Store Manager',
      role: 'manager',
    });

    const authenticated = await request(app.getHttpServer())
      .get('/api/v1/employees/echo')
      .set('Authorization', `Bearer ${token}`)
      .set('x-user-id', '999')
      .set('x-user-role', 'admin')
      .set('x-internal-token', 'spoofed-token')
      .expect(201);

    expect(authenticated.body.headers['x-user-id']).toBe('42');
    expect(authenticated.body.headers['x-user-role']).toBe('manager');
    expect(authenticated.body.headers['x-user-email']).toBe(
      'manager@example.com',
    );
    expect(authenticated.body.headers['x-user-name']).toBe('Store Manager');
    expect(authenticated.body.headers['x-internal-token']).toBeUndefined();
  });

  it('rejects path traversal and non-canonical paths before proxying', async () => {
    const encodedPaths = [
      '/api/v1/auth/%2e%2e/%2e%2e/internal/reports/orders',
      '/api/v1/auth/..%2f..%2finternal/reports/orders',
      '/api/v1/auth/%2E%2E/users',
      '/api/v1/auth//echo',
      '/api/v1/auth/echo%5c..%5cusers',
      '/api/v1/auth/echo%00',
    ];
    for (const path of encodedPaths) {
      const response = await request(app.getHttpServer()).get(path);
      expect(response.status, path).toBe(400);
    }

    for (const path of [
      '/api/v1/auth/../users',
      '/api/v1/auth/./echo',
      '/api/v1/auth/..',
    ]) {
      const response = await rawGetPath(path);
      expect(response.status, path).toBe(400);
    }
  });

  it('does not trust an invalid bearer token', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/tasks/echo')
      .set('Authorization', 'Bearer not-a-valid-token')
      .expect(201);

    expect(response.body.headers['x-user-id']).toBeUndefined();
    expect(response.body.headers['x-internal-token']).toBeUndefined();
    expect(response.body.headers.authorization).toBe(
      'Bearer not-a-valid-token',
    );
  });

  it('returns 502 only when the upstream connection fails', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/notifications/down')
      .expect(502);

    expect(response.body).toMatchObject({
      statusCode: 502,
      error: 'Bad Gateway',
    });
  });

  it('proxies Socket.IO polling requests with the original URL and query', async () => {
    const response = await request(app.getHttpServer())
      .get('/socket.io/?EIO=4&transport=polling&t=abc')
      .expect(201);

    expect(response.body).toMatchObject({
      method: 'GET',
      url: '/socket.io/?EIO=4&transport=polling&t=abc',
    });
  });

  it('returns 404 for unknown routes without calling a downstream service', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/unknown')
      .expect(404);

    expect(response.body).toMatchObject({
      statusCode: 404,
      path: '/api/v1/unknown',
    });
  });

  it('aggregates downstream health and reports degraded status', async () => {
    const healthy = await request(app.getHttpServer())
      .get('/health')
      .expect(200);
    expect(healthy.body).toMatchObject({
      status: 'ok',
      services: {
        gateway: 'up',
        auth: 'up',
        employee: 'up',
        task: 'up',
        notification: 'up',
        report: 'up',
      },
    });

    healthDown = true;
    const degraded = await request(app.getHttpServer())
      .get('/health')
      .expect(503);
    expect(degraded.body).toMatchObject({
      status: 'degraded',
      services: {
        gateway: 'up',
        auth: 'down',
        employee: 'down',
        task: 'down',
        notification: 'down',
        report: 'down',
      },
    });
    healthDown = false;
  });
});
