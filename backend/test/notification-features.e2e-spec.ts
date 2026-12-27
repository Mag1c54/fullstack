import { createHmac } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { Repository } from 'typeorm';
import { IncomingWebhookEvent } from '../apps/notification-service/src/webhooks/incoming-webhook-event.entity.js';
import {
  closeTestApp,
  createNotificationTestApp,
  trustedUser,
} from './utils/test-app.js';

const INTERNAL_TOKEN = 'test-internal-api-key-at-least-16-chars';
const INCOMING_SECRET = 'test-webhook-incoming-secret-32chars';

interface CampaignView {
  id: string;
  status: string;
  stats?: Record<string, number>;
}

async function waitFor<T>(
  action: () => Promise<T>,
  predicate: (value: T) => boolean,
  timeoutMs = 10_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last: T;
  for (;;) {
    last = await action();
    if (predicate(last)) {
      return last;
    }
    if (Date.now() >= deadline) {
      throw new Error('Timed out waiting for condition');
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}

function readWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs = 5_000,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('Timed out reading SSE stream')),
      timeoutMs,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

describe('Notifications, email, SMS and webhooks (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let webhookEndpointId: string;

  beforeAll(async () => {
    app = await createNotificationTestApp();
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  it('creates notifications internally, lists them, updates preferences and counts unread', async () => {
    const userId = 5;
    const headers = trustedUser(userId);

    const created = await request(app.getHttpServer())
      .post('/api/internal/notifications')
      .set('x-internal-token', INTERNAL_TOKEN)
      .send({
        userId,
        type: 'order.paid',
        title: 'Order paid',
        body: 'Order ORD-1 has been paid',
        data: { orderId: 1 },
        dedupeKey: 'e2e-order-paid-1',
      })
      .expect(201);
    expect(created.body.data).toMatchObject({
      userId,
      type: 'order.paid',
      title: 'Order paid',
      readAt: null,
    });
    const notificationId = created.body.data.id as string;

    await request(app.getHttpServer())
      .post('/api/internal/notifications')
      .set('x-internal-token', 'wrong-token')
      .send({ userId, type: 'order.paid', title: 'Nope', body: 'Nope' })
      .expect(401);

    const duplicate = await request(app.getHttpServer())
      .post('/api/internal/notifications')
      .set('x-internal-token', INTERNAL_TOKEN)
      .send({
        userId,
        type: 'order.paid',
        title: 'Order paid',
        body: 'Order ORD-1 has been paid',
        dedupeKey: 'e2e-order-paid-1',
      })
      .expect(201);
    expect(duplicate.body.data.id).toBe(notificationId);

    const second = await request(app.getHttpServer())
      .post('/api/internal/notifications')
      .set('x-internal-token', INTERNAL_TOKEN)
      .send({
        userId,
        type: 'order.shipped',
        title: 'Order shipped',
        body: 'Order ORD-1 has been shipped',
        dedupeKey: 'e2e-order-shipped-1',
      })
      .expect(201);
    const secondId = second.body.data.id as string;

    const list = await request(app.getHttpServer())
      .get('/api/v1/notifications?unreadOnly=true&limit=10')
      .set(headers)
      .expect(200);
    expect(list.body.meta.total).toBe(2);
    expect(list.body.data[0].id).toBe(secondId);

    const unreadBefore = await request(app.getHttpServer())
      .get('/api/v1/notifications/unread-count')
      .set(headers)
      .expect(200);
    expect(unreadBefore.body.data).toEqual({ count: 2 });

    const read = await request(app.getHttpServer())
      .patch(`/api/v1/notifications/${notificationId}/read`)
      .set(headers)
      .expect(200);
    expect(read.body.data.readAt).toEqual(expect.any(String));

    const unreadAfter = await request(app.getHttpServer())
      .get('/api/v1/notifications/unread-count')
      .set(headers)
      .expect(200);
    expect(unreadAfter.body.data).toEqual({ count: 1 });

    const readAll = await request(app.getHttpServer())
      .post('/api/v1/notifications/read-all')
      .set(headers)
      .expect(201);
    expect(readAll.body.data).toEqual({ updated: 1 });

    const unreadFinal = await request(app.getHttpServer())
      .get('/api/v1/notifications/unread-count')
      .set(headers)
      .expect(200);
    expect(unreadFinal.body.data).toEqual({ count: 0 });

    const preferences = await request(app.getHttpServer())
      .patch('/api/v1/notifications/preferences')
      .set(headers)
      .send({
        preferences: [
          { type: 'order.paid', channel: 'in_app', enabled: true },
          { type: 'order.paid', channel: 'email', enabled: false },
        ],
      })
      .expect(200);
    expect(preferences.body.data).toHaveLength(2);
    expect(preferences.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'order.paid',
          channel: 'in_app',
          enabled: true,
        }),
        expect.objectContaining({
          type: 'order.paid',
          channel: 'email',
          enabled: false,
        }),
      ]),
    );

    const fetchedPreferences = await request(app.getHttpServer())
      .get('/api/v1/notifications/preferences')
      .set(headers)
      .expect(200);
    expect(fetchedPreferences.body.data).toHaveLength(2);

    const removed = await request(app.getHttpServer())
      .delete(`/api/v1/notifications/${secondId}`)
      .set(headers)
      .expect(200);
    expect(removed.body.data).toEqual({ success: true });
  });

  it('streams new notifications and read events over SSE', async () => {
    const userId = 77;
    const controller = new AbortController();
    const response = await readWithTimeout(
      fetch(`${baseUrl}/api/v1/notifications/stream`, {
        headers: { 'x-user-id': String(userId) },
        signal: controller.signal,
      }),
      5_000,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const body = response.body;
    expect(body).not.toBeNull();
    const reader = (body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const readUntil = async (needle: string): Promise<void> => {
      while (!buffer.includes(needle)) {
        const chunk = await readWithTimeout(reader.read(), 5_000);
        if (chunk.done) {
          throw new Error(`SSE stream closed before receiving ${needle}`);
        }
        buffer += decoder.decode(chunk.value, { stream: true });
      }
    };

    try {
      const created = await request(app.getHttpServer())
        .post('/api/internal/notifications')
        .set('x-internal-token', INTERNAL_TOKEN)
        .send({
          userId,
          type: 'order.paid',
          title: 'SSE test',
          body: 'Hello from SSE',
        })
        .expect(201);

      await readUntil('event: notification');
      expect(buffer).toContain('"title":"SSE test"');
      expect(buffer).toContain('"unreadCount":1');

      await request(app.getHttpServer())
        .patch(`/api/v1/notifications/${created.body.data.id as string}/read`)
        .set('x-user-id', String(userId))
        .expect(200);

      await readUntil('event: read');
      expect(buffer).toContain(created.body.data.id as string);
    } finally {
      controller.abort();
      await reader.cancel().catch(() => undefined);
    }
  });

  it('manages email templates, suppressions and campaign delivery', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/email/templates')
      .set(trustedUser(10, 'user'))
      .expect(403);

    const admin = trustedUser(1, 'admin');
    const template = await request(app.getHttpServer())
      .post('/api/v1/email/templates')
      .set(admin)
      .send({
        code: 'e2e_welcome',
        name: 'Welcome email',
        subject: 'Hello {{name}}',
        html: '<p>Hello {{name}}, your code is {{code}}</p>',
      })
      .expect(201);
    expect(template.body.data).toMatchObject({
      code: 'e2e_welcome',
      isActive: true,
    });

    const suppression = await request(app.getHttpServer())
      .post('/api/v1/email/suppressions')
      .set(admin)
      .send({
        email: 'suppressed@example.com',
        reason: 'unsubscribed',
        source: 'e2e',
      })
      .expect(201);
    expect(suppression.body.data.email).toBe('suppressed@example.com');

    const suppressions = await request(app.getHttpServer())
      .get('/api/v1/email/suppressions')
      .set(admin)
      .expect(200);
    expect(suppressions.body.meta.total).toBe(1);

    const campaign = await request(app.getHttpServer())
      .post('/api/v1/email/campaigns')
      .set(admin)
      .send({
        name: 'E2E email campaign',
        templateCode: 'e2e_welcome',
        audienceFilter: {
          emails: ['Bob@Example.com', 'suppressed@example.com'],
        },
      })
      .expect(201);
    const campaignId = campaign.body.data.id as string;
    expect(campaign.body.data.status).toBe('draft');

    const testSend = await request(app.getHttpServer())
      .post(`/api/v1/email/campaigns/${campaignId}/test`)
      .set(admin)
      .send({ email: 'test@example.com' })
      .expect(201);
    expect(testSend.body.data).toEqual({ sent: true });

    await request(app.getHttpServer())
      .post(`/api/v1/email/campaigns/${campaignId}/test`)
      .set(admin)
      .send({ email: 'suppressed@example.com' })
      .expect(400);

    const sent = await request(app.getHttpServer())
      .post(`/api/v1/email/campaigns/${campaignId}/send`)
      .set(admin)
      .expect(201);
    expect(sent.body.data.status).toBe('sending');

    const deliveries = await waitFor(
      async () => {
        const response = await request(app.getHttpServer())
          .get(`/api/v1/email/campaigns/${campaignId}/deliveries`)
          .set(admin)
          .expect(200);
        return response.body.data as Array<{
          recipientEmail: string;
          status: string;
        }>;
      },
      (items) =>
        items.length === 1 &&
        (items[0]?.status === 'sent' || items[0]?.status === 'failed'),
    );
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]).toMatchObject({
      recipientEmail: 'bob@example.com',
      status: 'sent',
    });

    const completed = await waitFor(
      async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/email/campaigns?limit=20')
          .set(admin)
          .expect(200);
        return (response.body.data as CampaignView[]).find(
          (item) => item.id === campaignId,
        ) as CampaignView;
      },
      (item) => item?.status === 'sent',
    );
    expect(completed.stats?.sent).toBe(1);
  });

  it('manages SMS templates, opt-outs and campaign delivery', async () => {
    const manager = trustedUser(2, 'manager');
    const template = await request(app.getHttpServer())
      .post('/api/v1/sms/templates')
      .set(manager)
      .send({
        code: 'e2e_promo',
        name: 'Promo SMS',
        text: 'Привет, {{name}}!',
      })
      .expect(201);
    expect(template.body.data).toMatchObject({
      code: 'e2e_promo',
      isActive: true,
    });

    const optOut = await request(app.getHttpServer())
      .post('/api/v1/sms/opt-outs')
      .set(manager)
      .send({ phone: '+7 (999) 000-00-01', source: 'e2e' })
      .expect(201);
    expect(optOut.body.data.phone).toBe('+79990000001');

    const optOuts = await request(app.getHttpServer())
      .get('/api/v1/sms/opt-outs')
      .set(manager)
      .expect(200);
    expect(optOuts.body.meta.total).toBe(1);

    const campaign = await request(app.getHttpServer())
      .post('/api/v1/sms/campaigns')
      .set(manager)
      .send({
        name: 'E2E SMS campaign',
        templateCode: 'e2e_promo',
        audienceFilter: {
          phones: ['+7 (999) 123-45-67', '+79990000001'],
        },
      })
      .expect(201);
    const campaignId = campaign.body.data.id as string;
    expect(campaign.body.data.status).toBe('draft');

    const testSend = await request(app.getHttpServer())
      .post(`/api/v1/sms/campaigns/${campaignId}/test`)
      .set(manager)
      .send({ phone: '+7 (999) 123-45-67' })
      .expect(201);
    expect(testSend.body.data).toEqual({ sent: true });

    const sent = await request(app.getHttpServer())
      .post(`/api/v1/sms/campaigns/${campaignId}/send`)
      .set(manager)
      .expect(201);
    expect(sent.body.data.status).toBe('sending');

    const messages = await waitFor(
      async () => {
        const response = await request(app.getHttpServer())
          .get(`/api/v1/sms/campaigns/${campaignId}/messages`)
          .set(manager)
          .expect(200);
        return response.body.data as Array<{
          phone: string;
          text: string;
          status: string;
          segments: number;
        }>;
      },
      (items) =>
        items.length === 1 &&
        (items[0]?.status === 'sent' || items[0]?.status === 'failed'),
    );
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      phone: '+79991234567',
      status: 'sent',
    });
    expect(messages[0]?.text).toContain('Привет, Пользователь!');
    expect(messages[0]?.text).toContain('Отписаться: STOP');
    expect(messages[0]?.segments).toBeGreaterThanOrEqual(1);

    const completed = await waitFor(
      async () => {
        const response = await request(app.getHttpServer())
          .get('/api/v1/sms/campaigns?limit=20')
          .set(manager)
          .expect(200);
        return (response.body.data as CampaignView[]).find(
          (item) => item.id === campaignId,
        ) as CampaignView;
      },
      (item) => item?.status === 'sent',
    );
    expect(completed.stats?.sent).toBe(1);
  });

  it('manages webhook endpoints and verifies signed incoming webhooks once', async () => {
    const admin = trustedUser(1, 'admin');
    const user = trustedUser(10, 'user');

    await request(app.getHttpServer())
      .get('/api/v1/webhooks/endpoints')
      .set(user)
      .expect(403);

    const created = await request(app.getHttpServer())
      .post('/api/v1/webhooks/endpoints')
      .set(admin)
      .send({
        url: 'http://127.0.0.1:9/webhook-target',
        description: 'E2E endpoint',
        events: ['order.paid.v1', 'payment.succeeded.v1'],
      })
      .expect(201);
    webhookEndpointId = created.body.data.id as string;
    const secret = created.body.data.secret as string;
    expect(secret).toMatch(/^whsec_/);
    expect(created.body.data.isActive).toBe(true);

    const fetched = await request(app.getHttpServer())
      .get(`/api/v1/webhooks/endpoints/${webhookEndpointId}`)
      .set(admin)
      .expect(200);
    expect(fetched.body.data.secret).toBeUndefined();
    expect(fetched.body.data.description).toBe('E2E endpoint');

    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/webhooks/endpoints/${webhookEndpointId}`)
      .set(admin)
      .send({ description: 'Updated endpoint' })
      .expect(200);
    expect(updated.body.data.description).toBe('Updated endpoint');

    const rotated = await request(app.getHttpServer())
      .post(`/api/v1/webhooks/endpoints/${webhookEndpointId}/rotate-secret`)
      .set(admin)
      .expect(200);
    expect(rotated.body.data.secret).toMatch(/^whsec_/);
    expect(rotated.body.data.secret).not.toBe(secret);
    expect(rotated.body.data.previousSecretExpiresAt).toEqual(
      expect.any(String),
    );

    const testDelivery = await request(app.getHttpServer())
      .post(`/api/v1/webhooks/endpoints/${webhookEndpointId}/test`)
      .set(admin)
      .expect(202);
    expect(testDelivery.body.data).toMatchObject({
      deliveryId: expect.any(String),
      eventId: expect.any(String),
      status: 'pending',
    });

    const deliveries = await request(app.getHttpServer())
      .get(`/api/v1/webhooks/deliveries?endpointId=${webhookEndpointId}`)
      .set(admin)
      .expect(200);
    expect(deliveries.body.meta.total).toBe(1);

    const delivery = await request(app.getHttpServer())
      .get(
        `/api/v1/webhooks/deliveries/${testDelivery.body.data.deliveryId as string}`,
      )
      .set(admin)
      .expect(200);
    expect(Array.isArray(delivery.body.data.attemptHistory)).toBe(true);

    const events = await request(app.getHttpServer())
      .get('/api/v1/webhooks/events')
      .set(admin)
      .expect(200);
    expect(events.body.data.catalog).toEqual(
      expect.arrayContaining(['order.paid.v1', 'payment.succeeded.v1']),
    );

    const rawBody = JSON.stringify({
      id: 'evt-incoming-1',
      type: 'payment.succeeded',
      data: { amount: 1000 },
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac('sha256', INCOMING_SECRET)
      .update(`${timestamp}.${rawBody}`)
      .digest('hex');

    await request(app.getHttpServer())
      .post('/api/v1/webhooks/incoming/stripe')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', `sha256=${signature}`)
      .set('x-webhook-event-id', 'evt-incoming-1')
      .send(rawBody)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/webhooks/incoming/stripe')
      .set('Content-Type', 'application/json')
      .set('x-webhook-timestamp', timestamp)
      .set('x-webhook-signature', 'sha256=deadbeef')
      .set('x-webhook-event-id', 'evt-incoming-1')
      .send(rawBody)
      .expect(401);

    const accepted = await request(app.getHttpServer())
      .post('/api/v1/webhooks/incoming/stripe')
      .set('Content-Type', 'application/json')
      .set('x-webhook-timestamp', timestamp)
      .set('x-webhook-signature', `sha256=${signature}`)
      .set('x-webhook-event-id', 'evt-incoming-1')
      .send(rawBody)
      .expect(200);
    expect(accepted.body.data).toMatchObject({
      accepted: true,
      duplicate: false,
    });

    const duplicate = await request(app.getHttpServer())
      .post('/api/v1/webhooks/incoming/stripe')
      .set('Content-Type', 'application/json')
      .set('x-webhook-timestamp', timestamp)
      .set('x-webhook-signature', `sha256=${signature}`)
      .set('x-webhook-event-id', 'evt-incoming-1')
      .send(rawBody)
      .expect(200);
    expect(duplicate.body.data).toEqual({ accepted: true, duplicate: true });

    const incomingRepository = app.get<Repository<IncomingWebhookEvent>>(
      getRepositoryToken(IncomingWebhookEvent),
    );
    const processed = await waitFor(
      () =>
        incomingRepository.findOne({
          where: { id: accepted.body.data.id as string },
        }),
      (entity) => entity?.status === 'processed',
    );
    expect(processed?.provider).toBe('stripe');
    expect(processed?.providerEventId).toBe('evt-incoming-1');

    const deleted = await request(app.getHttpServer())
      .delete(`/api/v1/webhooks/endpoints/${webhookEndpointId}`)
      .set(admin)
      .expect(200);
    expect(deleted.body.data).toEqual({ success: true });
  });
});
