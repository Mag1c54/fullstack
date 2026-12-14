import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { bearer, closeTestApp, createTestApp, login } from './utils/test-app.js';

interface ProductResponse {
  data: Array<{ id: number; sku: string; price: number; stock: number; rating: number; category: string }>;
  meta: { page: number; limit: number; total: number; totalPages: number };
}

describe('Products API (e2e)', () => {
  let app: INestApplication;
  let managerToken: string;
  let userToken: string;

  beforeAll(async () => {
    app = await createTestApp();
    managerToken = await login(app, 'manager@example.com', 'Manager123!');
    userToken = await login(app, 'user@example.com', 'User123!');
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  it('paginates the catalogue', async () => {
    const first = await request(app.getHttpServer())
      .get('/api/v1/products?page=1&limit=5&sortBy=price&order=asc')
      .expect(200);

    const body = first.body as ProductResponse;
    expect(body.data).toHaveLength(5);
    expect(body.meta).toMatchObject({ page: 1, limit: 5, total: 15, totalPages: 3 });

    const second = await request(app.getHttpServer())
      .get('/api/v1/products?page=2&limit=5&sortBy=price&order=asc')
      .expect(200);

    expect(second.body.data[0].id).not.toBe(body.data[0].id);
  });

  it('filters by category, price and stock availability', async () => {
    const books = await request(app.getHttpServer())
      .get('/api/v1/products?category=books&limit=50')
      .expect(200);

    expect(books.body.meta.total).toBe(4);
    expect(books.body.data.every((p: { category: string }) => p.category === 'books')).toBe(true);

    const priced = await request(app.getHttpServer())
      .get('/api/v1/products?minPrice=100&maxPrice=200&limit=50')
      .expect(200);

    expect(priced.body.data.length).toBeGreaterThan(0);
    for (const product of priced.body.data as Array<{ price: number }>) {
      expect(product.price).toBeGreaterThanOrEqual(100);
      expect(product.price).toBeLessThanOrEqual(200);
    }

    const outOfStock = await request(app.getHttpServer())
      .get('/api/v1/products?inStock=false&limit=50')
      .expect(200);

    expect(outOfStock.body.data).toHaveLength(1);
    expect(outOfStock.body.data[0].sku).toBe('BOOK-003');
  });

  it('searches products by name, description and sku', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/products?search=headphones')
      .expect(200);

    expect(response.body.meta.total).toBe(1);
    expect(response.body.data[0].name).toBe('Wireless Headphones');

    const bySku = await request(app.getHttpServer())
      .get('/api/v1/products?search=ELEC-003')
      .expect(200);

    expect(bySku.body.data[0].sku).toBe('ELEC-003');
  });

  it('sorts by price and rating', async () => {
    const byPrice = await request(app.getHttpServer())
      .get('/api/v1/products?sortBy=price&order=desc&limit=20')
      .expect(200);

    const prices = byPrice.body.data.map((p: { price: number }) => p.price);
    expect(prices).toEqual([...prices].sort((a: number, b: number) => b - a));

    const byRating = await request(app.getHttpServer())
      .get('/api/v1/products?sortBy=rating&order=desc&limit=20')
      .expect(200);

    const ratings = byRating.body.data.map((p: { rating: number }) => p.rating);
    expect(ratings).toEqual([...ratings].sort((a: number, b: number) => b - a));
  });

  it('serves v1 and v2 response shapes independently', async () => {
    const v1 = await request(app.getHttpServer())
      .get('/api/v1/products?limit=1')
      .expect(200);

    expect(v1.body).toHaveProperty('data');
    expect(v1.body).toHaveProperty('meta');
    expect(v1.body).not.toHaveProperty('items');

    const v2 = await request(app.getHttpServer())
      .get('/api/v2/products?limit=1')
      .expect(200);

    expect(v2.body).toHaveProperty('items');
    expect(v2.body).toHaveProperty('pagination');
    expect(v2.body).not.toHaveProperty('data');
    expect(v2.body.items[0]).toMatchObject({
      inStock: expect.any(Boolean),
      priceFormatted: expect.stringMatching(/^\$\d+\.\d{2}$/),
      categoryLabel: expect.any(String),
    });

    const one = await request(app.getHttpServer())
      .get(`/api/v2/products/${v2.body.items[0].id}`)
      .expect(200);

    expect(one.body.item.id).toBe(v2.body.items[0].id);
  });

  it('returns 404 for a missing product and 400 for invalid pagination', async () => {
    const missing = await request(app.getHttpServer())
      .get('/api/v1/products/999999')
      .expect(404);

    expect(missing.body).toMatchObject({ statusCode: 404, error: 'Not Found' });

    const invalid = await request(app.getHttpServer())
      .get('/api/v1/products?page=0&limit=500')
      .expect(400);

    expect(invalid.body.error).toBe('Validation Failed');
    expect(invalid.body.message.join(' ')).toContain('page');
  });

  it('lets a manager create, update and deactivate a product', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set(bearer(managerToken))
      .send({
        sku: 'TEST-100',
        name: 'Test Product',
        description: 'A product created by an e2e test',
        price: 12.34,
        stock: 7,
        category: 'home',
        rating: 4.1,
      })
      .expect(201);

    expect(created.body.data).toMatchObject({ sku: 'TEST-100', price: 12.34, stock: 7 });
    const id = created.body.data.id;

    const duplicate = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set(bearer(managerToken))
      .send({
        sku: 'TEST-100',
        name: 'Duplicate',
        price: 1,
        stock: 1,
        category: 'other',
      })
      .expect(409);

    expect(duplicate.body.error).toBe('Conflict');

    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/products/${id}`)
      .set(bearer(managerToken))
      .send({ price: 15.5, stock: 9 })
      .expect(200);

    expect(updated.body.data).toMatchObject({ price: 15.5, stock: 9 });

    await request(app.getHttpServer())
      .patch(`/api/v1/products/${id}`)
      .set(bearer(userToken))
      .send({ price: 1 })
      .expect(403);

    const deactivated = await request(app.getHttpServer())
      .delete(`/api/v1/products/${id}`)
      .set(bearer(managerToken))
      .expect(200);

    expect(deactivated.body.data.isActive).toBe(false);

    await request(app.getHttpServer()).get(`/api/v1/products/${id}`).expect(404);
  });

  it('rejects unknown fields and invalid product data', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set(bearer(managerToken))
      .send({
        sku: 'bad sku',
        name: 'X',
        price: -10,
        stock: -1,
        category: 'not-a-category',
        adminOnly: true,
      })
      .expect(400);

    expect(response.body.error).toBe('Validation Failed');
    expect(response.body.message.length).toBeGreaterThanOrEqual(4);
  });
});
