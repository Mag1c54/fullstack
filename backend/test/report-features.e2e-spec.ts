import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  closeTestApp,
  createReportTestApp,
  trustedUser,
} from './utils/test-app.js';

interface ReportJobView {
  id: string;
  status: string;
  progress: number;
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
}

async function waitFor<T>(
  action: () => Promise<T>,
  predicate: (value: T) => boolean,
  timeoutMs = 20_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last: T;
  for (;;) {
    last = await action();
    if (predicate(last)) {
      return last;
    }
    if (Date.now() >= deadline) {
      throw new Error('Timed out waiting for report job');
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

describe('Report jobs and schedules (e2e)', () => {
  let app: INestApplication;
  const fetched: Array<{
    type: string;
    params: Record<string, unknown>;
    maxRows: number;
  }> = [];

  const owner = trustedUser(10, 'manager');
  const otherUser = trustedUser(11, 'manager');
  const regularUser = trustedUser(12, 'user');
  const admin = trustedUser(99, 'admin');

  beforeAll(async () => {
    app = await createReportTestApp({
      fetchRows: async (type, params, maxRows) => {
        fetched.push({ type, params, maxRows });
        if (type === 'orders') {
          return [
            {
              id: 1,
              orderNumber: 'ORD-REPORT-1',
              status: 'paid',
              total: 149.99,
              shippingAddress: 'Report Street 1',
              userName: 'Demo User',
              userEmail: 'user@example.com',
              createdAt: '2026-01-01T00:00:00.000Z',
            },
          ];
        }
        return [];
      },
    });
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  it('requires an identity header', async () => {
    await request(app.getHttpServer()).get('/api/v1/reports/jobs').expect(401);
  });

  it('forbids regular users and admin-only report types for managers', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/reports/jobs')
      .set(regularUser)
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/v1/reports/jobs')
      .set(regularUser)
      .send({ type: 'orders', format: 'csv' })
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/v1/reports/jobs')
      .set(owner)
      .send({ type: 'payments', format: 'csv' })
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/v1/reports/jobs')
      .set(owner)
      .send({ type: 'audit', format: 'csv' })
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/v1/reports/jobs')
      .set(owner)
      .send({ type: 'employees', format: 'csv' })
      .expect(403);
  });

  it('queues a report job, enforces ownership, downloads the file and deletes it', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/reports/jobs')
      .set(owner)
      .send({
        type: 'orders',
        format: 'xlsx',
        params: { status: 'paid' },
      })
      .expect(202);
    const job = created.body.data as ReportJobView;
    expect(job).toMatchObject({
      status: 'queued',
      progress: 0,
    });

    const completed = await waitFor(
      async () => {
        const response = await request(app.getHttpServer())
          .get(`/api/v1/reports/jobs/${job.id}`)
          .set(owner)
          .expect(200);
        return response.body.data as ReportJobView;
      },
      (item) => item.status === 'completed' || item.status === 'failed',
    );
    expect(completed.status).toBe('completed');
    expect(completed.progress).toBe(100);
    expect(completed.fileName).toMatch(/\.xlsx$/);
    expect(completed.mimeType).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(completed.sizeBytes).toBeGreaterThan(0);
    expect(fetched[0]).toMatchObject({
      type: 'orders',
      params: { status: 'paid' },
    });

    await request(app.getHttpServer())
      .get(`/api/v1/reports/jobs/${job.id}`)
      .set(otherUser)
      .expect(403);

    const adminView = await request(app.getHttpServer())
      .get(`/api/v1/reports/jobs/${job.id}`)
      .set(admin)
      .expect(200);
    expect(adminView.body.data.id).toBe(job.id);

    const list = await request(app.getHttpServer())
      .get('/api/v1/reports/jobs?status=completed&type=orders')
      .set(owner)
      .expect(200);
    expect(list.body.meta.total).toBe(1);

    await request(app.getHttpServer())
      .get(`/api/v1/reports/jobs/${job.id}/download`)
      .set(otherUser)
      .expect(403);

    const download = await request(app.getHttpServer())
      .get(`/api/v1/reports/jobs/${job.id}/download`)
      .set(owner)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(download.headers['content-type']).toContain('spreadsheetml.sheet');
    expect(download.headers['content-disposition']).toContain('attachment;');
    expect(download.headers['cache-control']).toBe('no-store');
    const buffer = download.body as Buffer;
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.subarray(0, 2).toString('utf8')).toBe('PK');

    const deleted = await request(app.getHttpServer())
      .delete(`/api/v1/reports/jobs/${job.id}`)
      .set(owner)
      .expect(200);
    expect(deleted.body.data).toEqual({ success: true });

    await request(app.getHttpServer())
      .get(`/api/v1/reports/jobs/${job.id}`)
      .set(owner)
      .expect(404);
  });

  it('generates a CSV report', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/reports/jobs')
      .set(owner)
      .send({ type: 'orders', format: 'csv' })
      .expect(202);
    const job = created.body.data as ReportJobView;

    await waitFor(
      async () => {
        const response = await request(app.getHttpServer())
          .get(`/api/v1/reports/jobs/${job.id}`)
          .set(owner)
          .expect(200);
        return response.body.data as ReportJobView;
      },
      (item) => item.status === 'completed' || item.status === 'failed',
    );

    const download = await request(app.getHttpServer())
      .get(`/api/v1/reports/jobs/${job.id}/download`)
      .set(owner)
      .expect(200);
    expect(download.headers['content-type']).toContain('text/csv');
    expect(download.text).toContain('ORD-REPORT-1');
    expect(download.text).toContain('paid');
  });

  it('generates a PDF report', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/reports/jobs')
      .set(owner)
      .send({ type: 'orders', format: 'pdf' })
      .expect(202);
    const job = created.body.data as ReportJobView;

    const completed = await waitFor(
      async () => {
        const response = await request(app.getHttpServer())
          .get(`/api/v1/reports/jobs/${job.id}`)
          .set(owner)
          .expect(200);
        return response.body.data as ReportJobView;
      },
      (item) => item.status === 'completed' || item.status === 'failed',
    );
    expect(completed.status).toBe('completed');
    expect(completed.mimeType).toBe('application/pdf');
    expect(completed.fileName).toMatch(/\.pdf$/);

    const download = await request(app.getHttpServer())
      .get(`/api/v1/reports/jobs/${job.id}/download`)
      .set(owner)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(download.headers['content-type']).toContain('application/pdf');
    const buffer = download.body as Buffer;
    expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });

  it('creates, lists, updates and deletes report schedules', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/reports/schedules')
      .set(owner)
      .send({
        type: 'orders',
        format: 'csv',
        cron: '0 9 * * 1',
        params: { status: 'paid' },
        recipients: ['Ops@Example.com', 'ops@example.com'],
      })
      .expect(201);
    const schedule = created.body.data as {
      id: string;
      enabled: boolean;
      recipients: string[];
      nextRunAt: string | null;
    };
    expect(schedule).toMatchObject({
      enabled: true,
      recipients: ['ops@example.com'],
    });
    expect(schedule.nextRunAt).toEqual(expect.any(String));

    const list = await request(app.getHttpServer())
      .get('/api/v1/reports/schedules')
      .set(owner)
      .expect(200);
    expect(list.body.meta.total).toBe(1);
    expect(list.body.data[0].id).toBe(schedule.id);

    await request(app.getHttpServer())
      .patch(`/api/v1/reports/schedules/${schedule.id}`)
      .set(otherUser)
      .send({ enabled: false })
      .expect(403);

    const disabled = await request(app.getHttpServer())
      .patch(`/api/v1/reports/schedules/${schedule.id}`)
      .set(owner)
      .send({ enabled: false })
      .expect(200);
    expect(disabled.body.data).toMatchObject({
      enabled: false,
      nextRunAt: null,
    });

    const invalidCron = await request(app.getHttpServer())
      .post('/api/v1/reports/schedules')
      .set(owner)
      .send({
        type: 'orders',
        format: 'csv',
        cron: 'not a cron',
      })
      .expect(400);
    expect(invalidCron.body.message).toContain('Invalid cron expression');

    const removed = await request(app.getHttpServer())
      .delete(`/api/v1/reports/schedules/${schedule.id}`)
      .set(owner)
      .expect(200);
    expect(removed.body.data).toEqual({ success: true });

    const empty = await request(app.getHttpServer())
      .get('/api/v1/reports/schedules')
      .set(owner)
      .expect(200);
    expect(empty.body.meta.total).toBe(0);
  });
});
