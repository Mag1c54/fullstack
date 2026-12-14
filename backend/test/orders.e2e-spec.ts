import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { bearer, closeTestApp, createTestApp, login } from './utils/test-app.js';

interface TestProduct {
  id: number;
  sku: string;
  price: number;
  stock: number;
}

interface OrderItemView {
  id: number;
  productId: number;
  productName: string;
  quantity: number;
  unitPrice: number;
}

interface OrderView {
  id: number;
  orderNumber: string;
  userId: number;
  status: string;
  total: number;
  items: OrderItemView[];
  user?: { id: number; email: string };
}

describe('Orders API (e2e)', () => {
  let app: INestApplication;
  let userToken: string;
  let adminToken: string;
  let managerToken: string;
  let customer2Token: string;
  let userId: number;

  async function getProduct(sku: string): Promise<TestProduct> {
    const response = await request(app.getHttpServer())
      .get(`/api/v1/products?search=${encodeURIComponent(sku)}&limit=10`)
      .expect(200);

    const product = (response.body.data as TestProduct[]).find((item) => item.sku === sku);
    expect(product).toBeDefined();
    return product as TestProduct;
  }

  async function getUserOrderCount(token: string): Promise<number> {
    const response = await request(app.getHttpServer())
      .get('/api/v1/orders?limit=100')
      .set(bearer(token))
      .expect(200);

    return response.body.meta.total as number;
  }

  beforeAll(async () => {
    app = await createTestApp();
    userToken = await login(app, 'user@example.com', 'User123!');
    adminToken = await login(app, 'admin@example.com', 'Admin123!');
    managerToken = await login(app, 'manager@example.com', 'Manager123!');
    customer2Token = await login(app, 'customer2@example.com', 'User123!');

    const me = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set(bearer(userToken))
      .expect(200);
    userId = me.body.data.id;
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  it('lists only the current user orders for regular users', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/orders?limit=50&sortBy=createdAt&order=asc')
      .set(bearer(userToken))
      .expect(200);

    expect(response.body.meta.total).toBe(2);
    expect(
      response.body.data.every(
        (order: OrderView) => (order.user?.id ?? order.userId) === userId,
      ),
    ).toBe(true);
    expect(response.body.data[0].items.length).toBeGreaterThan(0);
  });

  it('creates an order, decrements stock and calculates the total', async () => {
    const product = await getProduct('ELEC-002');
    const before = product.stock;

    const response = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(bearer(userToken))
      .send({
        shippingAddress: '1 Test Street, Test City',
        notes: 'Leave at the door',
        items: [{ productId: product.id, quantity: 2 }],
      })
      .expect(201);

    const order = response.body.data as OrderView;
    expect(order.status).toBe('pending');
    expect(order.total).toBeCloseTo(product.price * 2, 2);
    expect(order.items).toHaveLength(1);
    expect(order.items[0].quantity).toBe(2);

    const after = await getProduct('ELEC-002');
    expect(after.stock).toBe(before - 2);
  });

  it('rolls the whole transaction back when one product has no stock', async () => {
    const inStock = await getProduct('ELEC-002');
    const outOfStock = await getProduct('BOOK-003');
    expect(outOfStock.stock).toBe(0);

    const ordersBefore = await getUserOrderCount(userToken);

    const response = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(bearer(userToken))
      .send({
        shippingAddress: '1 Test Street, Test City',
        items: [
          { productId: inStock.id, quantity: 1 },
          { productId: outOfStock.id, quantity: 1 },
        ],
      })
      .expect(400);

    expect(response.body.message).toContain('Insufficient stock');

    const after = await getProduct('ELEC-002');
    expect(after.stock).toBe(inStock.stock);
    expect(await getUserOrderCount(userToken)).toBe(ordersBefore);
  });

  it('does not expose another user order', async () => {
    const product = await getProduct('ELEC-004');

    const created = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(bearer(adminToken))
      .send({
        shippingAddress: 'Admin Street 10',
        items: [{ productId: product.id, quantity: 1 }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/orders/${created.body.data.id}`)
      .set(bearer(userToken))
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/orders/${created.body.data.id}`)
      .set(bearer(adminToken))
      .expect(200);
  });

  it('changes order status with guarded transitions (manager)', async () => {
    const product = await getProduct('ELEC-004');
    const created = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(bearer(userToken))
      .send({
        shippingAddress: 'Status Street 5',
        items: [{ productId: product.id, quantity: 1 }],
      })
      .expect(201);

    const id = created.body.data.id;

    await request(app.getHttpServer())
      .patch(`/api/v1/orders/${id}/status`)
      .set(bearer(userToken))
      .send({ status: 'paid' })
      .expect(403);

    const paid = await request(app.getHttpServer())
      .patch(`/api/v1/orders/${id}/status`)
      .set(bearer(managerToken))
      .send({ status: 'paid' })
      .expect(200);

    expect(paid.body.data.status).toBe('paid');

    const invalid = await request(app.getHttpServer())
      .patch(`/api/v1/orders/${id}/status`)
      .set(bearer(managerToken))
      .send({ status: 'delivered' })
      .expect(409);

    expect(invalid.body.message).toContain('Cannot change order status');

    await request(app.getHttpServer())
      .patch(`/api/v1/orders/${id}/status`)
      .set(bearer(managerToken))
      .send({ status: 'shipped' })
      .expect(200);

    const delivered = await request(app.getHttpServer())
      .patch(`/api/v1/orders/${id}/status`)
      .set(bearer(managerToken))
      .send({ status: 'delivered' })
      .expect(200);

    expect(delivered.body.data.status).toBe('delivered');

    await request(app.getHttpServer())
      .delete(`/api/v1/orders/${id}`)
      .set(bearer(userToken))
      .expect(409);
  });

  it('cancels an order and restores stock exactly once', async () => {
    const product = await getProduct('SPORT-001');
    const stockBefore = product.stock;

    const created = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(bearer(userToken))
      .send({
        shippingAddress: 'Cancel Street 1',
        items: [{ productId: product.id, quantity: 3 }],
      })
      .expect(201);

    const id = created.body.data.id;
    expect((await getProduct('SPORT-001')).stock).toBe(stockBefore - 3);

    const cancelled = await request(app.getHttpServer())
      .delete(`/api/v1/orders/${id}`)
      .set(bearer(userToken))
      .expect(200);

    expect(cancelled.body.data.status).toBe('cancelled');
    expect((await getProduct('SPORT-001')).stock).toBe(stockBefore);

    await request(app.getHttpServer())
      .delete(`/api/v1/orders/${id}`)
      .set(bearer(userToken))
      .expect(200);

    expect((await getProduct('SPORT-001')).stock).toBe(stockBefore);

    await request(app.getHttpServer())
      .delete(`/api/v1/orders/${id}`)
      .set(bearer(customer2Token))
      .expect(404);
  });

  it('filters, searches, sorts and paginates orders for admins', async () => {
    const filtered = await request(app.getHttpServer())
      .get(`/api/v1/orders?status=cancelled&userId=${userId}&limit=100`)
      .set(bearer(adminToken))
      .expect(200);

    expect(filtered.body.data.length).toBeGreaterThan(0);
    expect(
      filtered.body.data.every(
        (order: OrderView) =>
          order.status === 'cancelled' && (order.user?.id ?? order.userId) === userId,
      ),
    ).toBe(true);

    const orderNumber = filtered.body.data[0].orderNumber as string;
    const searched = await request(app.getHttpServer())
      .get(`/api/v1/orders?search=${encodeURIComponent(orderNumber)}`)
      .set(bearer(adminToken))
      .expect(200);

    expect(searched.body.data).toHaveLength(1);
    expect(searched.body.data[0].orderNumber).toBe(orderNumber);

    const sorted = await request(app.getHttpServer())
      .get('/api/v1/orders?sortBy=total&order=desc&limit=100')
      .set(bearer(adminToken))
      .expect(200);

    const totals = sorted.body.data.map((order: OrderView) => order.total);
    expect(totals).toEqual([...totals].sort((a: number, b: number) => b - a));

    const future = await request(app.getHttpServer())
      .get('/api/v1/orders?dateFrom=2099-01-01T00:00:00.000Z')
      .set(bearer(adminToken))
      .expect(200);

    expect(future.body.meta.total).toBe(0);

    const page = await request(app.getHttpServer())
      .get('/api/v1/orders?page=1&limit=2')
      .set(bearer(adminToken))
      .expect(200);

    expect(page.body.data).toHaveLength(2);
    expect(page.body.meta.limit).toBe(2);
  });

  it('records order events in audit logs', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/audit-logs?limit=100&entityType=order')
      .set(bearer(adminToken))
      .expect(200);

    const actions = response.body.data.map((entry: { action: string }) => entry.action);
    expect(actions).toEqual(
      expect.arrayContaining(['order.created', 'order.status_changed', 'order.cancelled']),
    );
  });
});
