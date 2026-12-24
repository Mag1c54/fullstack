import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, closeTestApp } from './utils/test-app.js';

describe('System endpoints (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  it('GET / returns API metadata', async () => {
    const response = await request(app.getHttpServer()).get('/').expect(200);

    expect(response.body).toMatchObject({
      name: 'Fullstack API',
      documentation: '/api/docs',
      versions: ['v1', 'v2'],
    });
  });

  it('GET /health reports database health', async () => {
    const response = await request(app.getHttpServer())
      .get('/health')
      .expect(200);

    expect(response.body).toMatchObject({ status: 'ok', database: 'up' });
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('returns a unified 404 error with a request id', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/does-not-exist')
      .set('x-request-id', 'test-request-id')
      .expect(404);

    expect(response.body).toMatchObject({
      statusCode: 404,
      error: 'Not Found',
      path: '/api/v1/does-not-exist',
      method: 'GET',
      requestId: 'test-request-id',
    });
    expect(response.body.timestamp).toEqual(expect.any(String));
    expect(response.headers['x-request-id']).toBe('test-request-id');
  });

  it('exposes CORS headers for browser clients', async () => {
    const response = await request(app.getHttpServer())
      .get('/health')
      .set('Origin', 'http://example.com')
      .expect(200);

    expect(response.headers['access-control-allow-origin']).toBe(
      'http://example.com',
    );
    expect(
      response.headers['access-control-allow-credentials'],
    ).toBeUndefined();
  });

  it('exposes Prometheus metrics on the version-neutral /metrics endpoint', async () => {
    await request(app.getHttpServer()).get('/health').expect(200);

    const response = await request(app.getHttpServer())
      .get('/metrics')
      .expect(200);

    expect(response.headers['content-type']).toContain('text/plain');
    expect(response.text).toContain('process_resident_memory_bytes');
    expect(response.text).toContain('http_requests_total');
    expect(response.text).toMatch(
      /http_requests_total\{method="GET",route="\/health",status_code="200"\}/,
    );
  });

  it('serves generated Swagger documentation for both API versions', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);

    expect(response.body.openapi).toMatch(/^3\./);
    expect(Object.keys(response.body.paths)).toEqual(
      expect.arrayContaining([
        '/api/v1/auth/login',
        '/api/v1/products',
        '/api/v2/products',
        '/api/v1/orders',
      ]),
    );
    expect(response.body.components.securitySchemes.bearer).toMatchObject({
      type: 'http',
      scheme: 'bearer',
    });
  });
});
