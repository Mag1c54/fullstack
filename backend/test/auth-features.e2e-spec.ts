import { createHmac } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { generate } from 'otplib';
import request from 'supertest';
import { RedisService } from '../libs/common/src/redis/redis.service.js';
import {
  bearer,
  closeTestApp,
  createTestApp,
  login,
} from './utils/test-app.js';

interface ProductView {
  id: number;
  sku: string;
  price: number;
}

interface OrderView {
  id: number;
  status: string;
  total: number;
}

interface PaymentView {
  id: string;
  orderId: number;
  provider: string;
  providerPaymentId: string;
  amountMinor: number;
  currency: string;
  status: string;
  idempotencyKey: string | null;
}

interface RefundView {
  id: string;
  paymentId: string;
  amountMinor: number;
  status: string;
}

const PAYMENT_WEBHOOK_SECRET = 'test-payment-webhook-secret-32chars';

describe('OTP, MFA, OAuth and payments (e2e)', () => {
  let app: INestApplication;
  let redisService: RedisService;
  let userToken: string;
  let adminToken: string;
  let customer2Token: string;

  async function createPendingOrder(token: string): Promise<OrderView> {
    const products = await request(app.getHttpServer())
      .get('/api/v1/products?search=ELEC-004&limit=10')
      .expect(200);
    const product = (products.body.data as ProductView[]).find(
      (item) => item.sku === 'ELEC-004',
    );
    expect(product).toBeDefined();

    const created = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(bearer(token))
      .send({
        shippingAddress: 'Payment Street 1',
        items: [{ productId: (product as ProductView).id, quantity: 1 }],
      })
      .expect(201);

    return created.body.data as OrderView;
  }

  beforeAll(async () => {
    app = await createTestApp();
    redisService = app.get(RedisService);
    userToken = await login(app, 'user@example.com', 'User123!');
    adminToken = await login(app, 'admin@example.com', 'Admin123!');
    customer2Token = await login(app, 'customer2@example.com', 'User123!');
  });

  beforeEach(async () => {
    await Promise.all([
      redisService.delByPrefix('rate-limit:login:'),
      redisService.delByPrefix('otp:'),
      redisService.delByPrefix('mfa:'),
    ]);
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  it('requests and verifies a one-time login code', async () => {
    const requested = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ channel: 'email', purpose: 'login', email: 'User@Example.com' })
      .expect(200);

    expect(requested.body.message).toEqual(expect.any(String));
    expect(requested.body.devCode).toMatch(/^\d{6}$/);

    const verified = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({
        channel: 'email',
        purpose: 'login',
        email: 'user@example.com',
        code: requested.body.devCode,
      })
      .expect(200);

    expect(verified.body.accessToken).toEqual(expect.any(String));
    expect(verified.body.user).toMatchObject({ email: 'user@example.com' });

    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({
        channel: 'email',
        purpose: 'login',
        email: 'user@example.com',
        code: requested.body.devCode,
      })
      .expect(400);
  });

  it('sets up TOTP MFA, requires it at login and disables it again', async () => {
    const statusBefore = await request(app.getHttpServer())
      .get('/api/v1/auth/mfa/status')
      .set(bearer(userToken))
      .expect(200);
    expect(statusBefore.body.data).toEqual({ enabled: false });

    const setup = await request(app.getHttpServer())
      .post('/api/v1/auth/mfa/setup')
      .set(bearer(userToken))
      .expect(200);
    const secret = setup.body.data.secret as string;
    expect(secret).toEqual(expect.any(String));
    expect(setup.body.data.otpauthUrl).toContain('otpauth://totp/');
    expect(setup.body.data.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);

    const enabled = await request(app.getHttpServer())
      .post('/api/v1/auth/mfa/enable')
      .set(bearer(userToken))
      .send({ code: await generate({ secret }) })
      .expect(200);
    expect(enabled.body.data.enabled).toBe(true);
    expect(enabled.body.data.backupCodes).toHaveLength(8);

    const challenge = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'user@example.com', password: 'User123!' })
      .expect(200);
    expect(challenge.body).toMatchObject({ mfaRequired: true });
    expect(challenge.body.challengeToken).toEqual(expect.any(String));
    expect(challenge.body.accessToken).toBeUndefined();

    const verified = await request(app.getHttpServer())
      .post('/api/v1/auth/mfa/verify')
      .send({
        challengeToken: challenge.body.challengeToken,
        code: await generate({ secret }),
      })
      .expect(200);
    expect(verified.body.accessToken).toEqual(expect.any(String));
    expect(verified.body.user).toMatchObject({ email: 'user@example.com' });

    const otpRequested = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ channel: 'email', purpose: 'login', email: 'user@example.com' })
      .expect(200);
    const otpChallenge = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({
        channel: 'email',
        purpose: 'login',
        email: 'user@example.com',
        code: otpRequested.body.devCode,
      })
      .expect(200);
    expect(otpChallenge.body).toMatchObject({ mfaRequired: true });
    expect(otpChallenge.body.challengeToken).toEqual(expect.any(String));
    expect(otpChallenge.body.accessToken).toBeUndefined();

    const otpVerified = await request(app.getHttpServer())
      .post('/api/v1/auth/mfa/verify')
      .send({
        challengeToken: otpChallenge.body.challengeToken,
        code: await generate({ secret }),
      })
      .expect(200);
    expect(otpVerified.body.accessToken).toEqual(expect.any(String));

    const disabled = await request(app.getHttpServer())
      .post('/api/v1/auth/mfa/disable')
      .set(bearer(verified.body.accessToken as string))
      .send({ password: 'User123!', code: await generate({ secret }) })
      .expect(200);
    expect(disabled.body.data).toEqual({ success: true });

    const statusAfter = await request(app.getHttpServer())
      .get('/api/v1/auth/mfa/status')
      .set(bearer(userToken))
      .expect(200);
    expect(statusAfter.body.data).toEqual({ enabled: false });
  });

  it('exposes disabled OAuth providers, redirects callback errors and rejects invalid codes', async () => {
    const providers = await request(app.getHttpServer())
      .get('/api/v1/auth/oauth/providers')
      .expect(200);
    expect(providers.body.data).toEqual([
      { provider: 'google', enabled: false },
      { provider: 'yandex', enabled: false },
    ]);

    const callback = await request(app.getHttpServer())
      .get('/api/v1/auth/oauth/google/callback?error=access_denied')
      .expect(302);
    expect(callback.headers.location).toBe(
      'http://localhost:5173/login?oauthError=access_denied',
    );

    await request(app.getHttpServer())
      .get('/api/v1/auth/oauth/google/callback?state=missing&code=abc')
      .expect(302)
      .expect((response) => {
        expect(response.headers.location).toBe(
          'http://localhost:5173/login?oauthError=invalid_state',
        );
      });

    await request(app.getHttpServer())
      .get('/api/v1/auth/oauth/google/start')
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/auth/oauth/google/exchange')
      .send({ code: 'not-a-real-code' })
      .expect(401);

    const accounts = await request(app.getHttpServer())
      .get('/api/v1/auth/oauth/accounts')
      .set(bearer(userToken))
      .expect(200);
    expect(accounts.body.data).toEqual([]);
  });

  it('creates an idempotent payment, confirms it in mock mode, refunds and marks the order paid', async () => {
    const order = await createPendingOrder(userToken);
    const expectedAmount = Math.round(order.total * 100);

    const created = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set(bearer(userToken))
      .set('Idempotency-Key', 'e2e-payment-key-1')
      .send({ orderId: order.id })
      .expect(201);
    const payment = created.body.data as PaymentView;
    expect(payment).toMatchObject({
      orderId: order.id,
      provider: 'mock',
      status: 'pending',
      amountMinor: expectedAmount,
      currency: 'RUB',
      idempotencyKey: 'e2e-payment-key-1',
    });
    expect(payment.providerPaymentId).toEqual(expect.any(String));

    const repeated = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set(bearer(userToken))
      .set('Idempotency-Key', 'e2e-payment-key-1')
      .send({ orderId: order.id })
      .expect(201);
    expect(repeated.body.data.id).toBe(payment.id);

    await request(app.getHttpServer())
      .get(`/api/v1/payments/${payment.id}`)
      .set(bearer(customer2Token))
      .expect(404);

    const listed = await request(app.getHttpServer())
      .get(`/api/v1/payments?orderId=${order.id}`)
      .set(bearer(userToken))
      .expect(200);
    expect(listed.body.meta.total).toBe(1);

    const confirmed = await request(app.getHttpServer())
      .post(`/api/v1/payments/${payment.id}/mock/confirm`)
      .set(bearer(userToken))
      .expect(200);
    expect(confirmed.body.data).toMatchObject({
      id: payment.id,
      status: 'succeeded',
    });
    expect(confirmed.body.data.paidAt).toEqual(expect.any(String));

    const orderAfterPayment = await request(app.getHttpServer())
      .get(`/api/v1/orders/${order.id}`)
      .set(bearer(userToken))
      .expect(200);
    expect(orderAfterPayment.body.data.status).toBe('paid');

    const refunded = await request(app.getHttpServer())
      .post(`/api/v1/payments/${payment.id}/refund`)
      .set(bearer(adminToken))
      .set('Idempotency-Key', 'e2e-refund-key-1')
      .send({ amountMinor: 1000, reason: 'Partial refund' })
      .expect(201);
    expect(refunded.body.data as RefundView).toMatchObject({
      paymentId: payment.id,
      amountMinor: 1000,
      status: 'succeeded',
    });

    const updated = await request(app.getHttpServer())
      .get(`/api/v1/payments/${payment.id}`)
      .set(bearer(userToken))
      .expect(200);
    expect(updated.body.data.status).toBe('partially_refunded');
  });

  it('serves internal report rows to trusted services only', async () => {
    await createPendingOrder(userToken);
    const token = 'test-internal-api-key-at-least-16-chars';
    await request(app.getHttpServer())
      .get('/api/internal/reports/orders')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/internal/reports/orders')
      .set('x-internal-token', 'wrong-token')
      .expect(401);

    for (const path of ['orders', 'products', 'payments', 'audit', 'users']) {
      const response = await request(app.getHttpServer())
        .get(`/api/internal/reports/${path}?limit=10`)
        .set('x-internal-token', token)
        .expect(200);
      expect(Array.isArray(response.body.data)).toBe(true);
      expect(response.body).toHaveProperty('nextCursor');
    }

    const orders = await request(app.getHttpServer())
      .get('/api/internal/reports/orders?limit=1')
      .set('x-internal-token', token)
      .expect(200);
    expect(orders.body.data[0]).toMatchObject({
      orderNumber: expect.any(String),
      status: expect.any(String),
      createdAt: expect.any(String),
    });

    const badDate = await request(app.getHttpServer())
      .get('/api/internal/reports/products?dateFrom=not-a-date')
      .set('x-internal-token', token)
      .expect(400);
    expect(badDate.body.message).toContain('valid ISO date');
  });

  it('applies a signed payment provider webhook once', async () => {
    const order = await createPendingOrder(userToken);
    const created = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set(bearer(userToken))
      .set('Idempotency-Key', 'e2e-payment-key-webhook')
      .send({ orderId: order.id })
      .expect(201);
    const payment = created.body.data as PaymentView;

    const payload = {
      event: 'payment.succeeded',
      eventId: 'e2e-payment-event-1',
      object: {
        id: payment.providerPaymentId,
        status: 'succeeded',
        amount: {
          value: (payment.amountMinor / 100).toFixed(2),
          currency: 'RUB',
        },
      },
    };
    const rawBody = JSON.stringify(payload);
    const signature = createHmac('sha256', PAYMENT_WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex');

    await request(app.getHttpServer())
      .post('/api/v1/payments/webhooks/mock')
      .set('Content-Type', 'application/json')
      .send(rawBody)
      .expect(401);

    const accepted = await request(app.getHttpServer())
      .post('/api/v1/payments/webhooks/mock')
      .set('Content-Type', 'application/json')
      .set('x-payment-webhook-signature', `sha256=${signature}`)
      .send(rawBody)
      .expect(200);
    expect(accepted.body.data).toEqual({ accepted: true });

    const duplicate = await request(app.getHttpServer())
      .post('/api/v1/payments/webhooks/mock')
      .set('Content-Type', 'application/json')
      .set('x-payment-webhook-signature', `sha256=${signature}`)
      .send(rawBody)
      .expect(200);
    expect(duplicate.body.data).toEqual({ accepted: true, duplicate: true });

    const updatedPayment = await request(app.getHttpServer())
      .get(`/api/v1/payments/${payment.id}`)
      .set(bearer(userToken))
      .expect(200);
    expect(updatedPayment.body.data.status).toBe('succeeded');

    const updatedOrder = await request(app.getHttpServer())
      .get(`/api/v1/orders/${order.id}`)
      .set(bearer(userToken))
      .expect(200);
    expect(updatedOrder.body.data.status).toBe('paid');
  });
});
