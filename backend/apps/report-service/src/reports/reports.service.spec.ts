import type { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import type { Repository } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RedisService } from '@app/common/redis/redis.service.js';
import type { ReportDataClient } from './report-data.client.js';
import { REPORT_JOB_ID_PREFIX } from './report.constants.js';
import { ReportJob } from './report-job.entity.js';
import { ReportSchedule } from './report-schedule.entity.js';
import type { ReportStorageService } from './report-storage.service.js';
import { computeNextCronDate, ReportsService } from './reports.service.js';

function createJob(overrides: Partial<ReportJob> = {}): ReportJob {
  return {
    id: 'job-1',
    userId: 1,
    type: 'orders',
    format: 'xlsx',
    params: {},
    recipients: [],
    status: 'completed',
    progress: 100,
    fileKey: 'reports/1/job-1.xlsx',
    fileName: 'orders-report-job-1.xlsx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    sizeBytes: 100,
    error: null,
    attempts: 1,
    startedAt: null,
    completedAt: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  } as ReportJob;
}

function createSchedule(
  overrides: Partial<ReportSchedule> = {},
): ReportSchedule {
  return {
    id: 'schedule-1',
    userId: 1,
    type: 'orders',
    format: 'xlsx',
    cron: '0 9 * * 1',
    params: {},
    recipients: [],
    enabled: true,
    nextRunAt: new Date('2026-01-05T09:00:00Z'),
    lastRunAt: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  } as ReportSchedule;
}

function createService(
  options: { jobs?: ReportJob[]; schedules?: ReportSchedule[] } = {},
) {
  const jobs = options.jobs ?? [];
  const schedules = options.schedules ?? [];

  const jobsRepository = {
    findOne: vi.fn(async ({ where }: { where: { id: string } }) => {
      return jobs.find((item) => item.id === where.id) ?? null;
    }),
    find: vi.fn(async () => jobs.filter((item) => item.status === 'completed')),
    create: vi.fn((data: Partial<ReportJob>) => data as ReportJob),
    save: vi.fn(async (entity: ReportJob) => {
      const existing = jobs.findIndex((item) => item.id === entity.id);
      if (existing >= 0) {
        jobs[existing] = entity;
      } else {
        if (!entity.id) entity.id = `job-${jobs.length + 1}`;
        jobs.push(entity);
      }
      return entity;
    }),
    delete: vi.fn(async ({ id }: { id: string }) => {
      const index = jobs.findIndex((item) => item.id === id);
      if (index >= 0) jobs.splice(index, 1);
      return { affected: 1 };
    }),
    createQueryBuilder: vi.fn(() => {
      const builder = {
        andWhere: vi.fn(() => builder),
        orderBy: vi.fn(() => builder),
        skip: vi.fn(() => builder),
        take: vi.fn(() => builder),
        getManyAndCount: vi.fn(async () => [[], 0]),
      };
      return builder;
    }),
  };

  const schedulesRepository = {
    findOne: vi.fn(async ({ where }: { where: { id: string } }) => {
      return schedules.find((item) => item.id === where.id) ?? null;
    }),
    find: vi.fn(async () => schedules.filter((item) => item.enabled)),
    count: vi.fn(async ({ where }: { where: { userId: number } }) => {
      return schedules.filter((item) => item.userId === where.userId).length;
    }),
    create: vi.fn((data: Partial<ReportSchedule>) => data as ReportSchedule),
    save: vi.fn(async (entity: ReportSchedule) => {
      const existing = schedules.findIndex((item) => item.id === entity.id);
      if (existing >= 0) {
        schedules[existing] = entity;
      } else {
        if (!entity.id) entity.id = `schedule-${schedules.length + 1}`;
        schedules.push(entity);
      }
      return entity;
    }),
    remove: vi.fn(async (entity: ReportSchedule) => {
      const index = schedules.indexOf(entity);
      if (index >= 0) schedules.splice(index, 1);
      return entity;
    }),
    createQueryBuilder: vi.fn(() => {
      const builder = {
        andWhere: vi.fn(() => builder),
        orderBy: vi.fn(() => builder),
        skip: vi.fn(() => builder),
        take: vi.fn(() => builder),
        getManyAndCount: vi.fn(async () => [[], 0]),
      };
      return builder;
    }),
  };

  const queueJob = { remove: vi.fn(async () => undefined) };
  const queue = {
    add: vi.fn(async () => ({ id: 'bull-job' })),
    getJob: vi.fn(async () => queueJob),
  };

  const configService = {
    get: vi.fn((key: string) => (key === 'reports.maxRows' ? 1000 : undefined)),
  };
  const redisService = {
    incr: vi.fn(async () => 1),
    expire: vi.fn(async () => 1),
    incrementWithTtl: vi.fn(async () => 1),
    setNx: vi.fn(async () => true),
    del: vi.fn(async () => 1),
  };
  const storage = {
    getPresignedDownloadUrl: vi.fn(async () => null as string | null),
    getLocalFile: vi.fn(async () => null as unknown),
    deleteObject: vi.fn(async () => undefined),
    putObject: vi.fn(async () => undefined),
  };
  const dataClient = {
    fetchRows: vi.fn(async () => []),
  };

  const service = new ReportsService(
    jobsRepository as unknown as Repository<ReportJob>,
    schedulesRepository as unknown as Repository<ReportSchedule>,
    queue as unknown as Queue,
    configService as unknown as ConfigService,
    redisService as unknown as RedisService,
    storage as unknown as ReportStorageService,
    dataClient as unknown as ReportDataClient,
  );

  return {
    service,
    jobs,
    schedules,
    jobsRepository,
    schedulesRepository,
    queue,
    queueJob,
    storage,
    dataClient,
    redisService,
  };
}

describe('computeNextCronDate', () => {
  it('computes the next run in UTC', () => {
    const next = computeNextCronDate(
      '0 9 * * 1',
      new Date('2026-01-01T00:00:00Z'),
    );
    expect(next.toISOString()).toBe('2026-01-05T09:00:00.000Z');
  });

  it('throws a bad request for invalid cron expressions', () => {
    expect(() => computeNextCronDate('not a cron')).toThrow(
      'Invalid cron expression',
    );
  });
});

describe('ReportsService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const manager = { userId: 1, role: 'manager' };
  const otherManager = { userId: 2, role: 'manager' };
  const admin = { userId: 99, role: 'admin' };

  it('creates a job, normalizes params and enqueues it with the report job id prefix', async () => {
    const { service, jobs, queue, redisService } = createService();

    const job = await service.createJob(manager, {
      type: 'orders',
      format: 'xlsx',
      params: { status: 'paid', category: '', unknown: 'ignored' } as never,
    });

    expect(job.status).toBe('queued');
    expect(job.params).toEqual({ status: 'paid' });
    expect(job.recipients).toEqual([]);
    expect(jobs).toHaveLength(1);
    expect(redisService.incrementWithTtl).toHaveBeenCalledWith(
      'report:rate-limit:1',
      60,
    );
    expect(queue.add).toHaveBeenCalledWith(
      'generate',
      { jobId: job.id },
      expect.objectContaining({ jobId: `${REPORT_JOB_ID_PREFIX}${job.id}` }),
    );
  });

  it('enforces role-based report type access', async () => {
    const { service } = createService();

    await expect(
      service.createJob(
        { userId: 1, role: 'user' },
        { type: 'orders', format: 'csv' },
      ),
    ).rejects.toThrow('Reports are not available for this role');
    await expect(
      service.createJob(manager, { type: 'payments', format: 'csv' }),
    ).rejects.toThrow('You do not have access to this report type');
    await expect(
      service.createJob(manager, { type: 'audit', format: 'csv' }),
    ).rejects.toThrow('You do not have access to this report type');
    await expect(
      service.createJob(manager, { type: 'employees', format: 'csv' }),
    ).rejects.toThrow('You do not have access to this report type');
    await expect(
      service.createJob(admin, { type: 'payments', format: 'csv' }),
    ).resolves.toMatchObject({ type: 'payments' });
  });

  it('enforces the per-user rate limit and fails closed when Redis is down', async () => {
    const { service, redisService } = createService();
    redisService.incrementWithTtl.mockResolvedValue(11);

    await expect(
      service.createJob(manager, { type: 'orders', format: 'csv' }),
    ).rejects.toThrow(
      'Too many report jobs requested. Please try again later.',
    );

    const failing = createService();
    failing.redisService.incrementWithTtl.mockRejectedValue(
      new Error('redis down'),
    );
    await expect(
      failing.service.createJob(manager, { type: 'orders', format: 'csv' }),
    ).rejects.toThrow('Report service is temporarily unavailable');
  });

  it('enforces ownership on job access and download', async () => {
    const job = createJob();
    const { service } = createService({ jobs: [job] });

    await expect(service.getJob(manager, job.id)).resolves.toBe(job);
    await expect(service.getJob(otherManager, job.id)).rejects.toThrow(
      'You do not have access to this report job',
    );
    await expect(service.getJob(admin, job.id)).resolves.toBe(job);
    await expect(service.getJob(manager, 'missing')).rejects.toThrow(
      'Report job with id missing was not found',
    );
    await expect(
      service.getJob({ userId: 1, role: 'user' }, job.id),
    ).rejects.toThrow('Reports are not available for this role');
  });

  it('returns a presigned redirect or a local file stream for completed jobs', async () => {
    const job = createJob();
    const { service, storage } = createService({ jobs: [job] });

    storage.getPresignedDownloadUrl.mockResolvedValue(
      'https://s3.example/report',
    );
    await expect(service.resolveDownload(manager, job.id)).resolves.toEqual({
      kind: 'redirect',
      url: 'https://s3.example/report',
    });

    storage.getPresignedDownloadUrl.mockResolvedValue(null);
    storage.getLocalFile.mockResolvedValue({
      path: '/tmp/report.xlsx',
      sizeBytes: 100,
      stream: {} as NodeJS.ReadableStream,
    });
    await expect(
      service.resolveDownload(manager, job.id),
    ).resolves.toMatchObject({
      kind: 'file',
      fileName: job.fileName,
      mimeType: job.mimeType,
      sizeBytes: 100,
    });

    storage.getLocalFile.mockResolvedValue(null);
    await expect(service.resolveDownload(manager, job.id)).rejects.toThrow(
      'Report file is no longer available',
    );

    const pending = createJob({ id: 'job-2', status: 'processing' });
    const pendingService = createService({ jobs: [pending] });
    await expect(
      pendingService.service.resolveDownload(manager, pending.id),
    ).rejects.toThrow(
      'Report job is not ready for download (status: processing)',
    );
  });

  it('cancels queued jobs, removes them from the queue and deletes stored files', async () => {
    const queued = createJob({ id: 'job-1', status: 'queued', fileKey: null });
    const completed = createJob({
      id: 'job-2',
      status: 'completed',
      fileKey: 'reports/1/job-2.xlsx',
    });
    const { service, jobs, queue, queueJob, storage } = createService({
      jobs: [queued, completed],
    });

    await expect(service.deleteJob(manager, queued.id)).resolves.toEqual({
      success: true,
    });
    expect(queue.getJob).toHaveBeenCalledWith(`${REPORT_JOB_ID_PREFIX}job-1`);
    expect(queueJob.remove).toHaveBeenCalledTimes(1);
    expect(jobs.find((item) => item.id === 'job-1')).toBeUndefined();

    await expect(service.deleteJob(manager, completed.id)).resolves.toEqual({
      success: true,
    });
    expect(storage.deleteObject).toHaveBeenCalledWith('reports/1/job-2.xlsx');
    expect(jobs).toHaveLength(0);
  });

  it('creates schedules with normalized recipients and next run date', async () => {
    const { service, schedules } = createService();

    const schedule = await service.createSchedule(manager, {
      type: 'orders',
      format: 'xlsx',
      cron: '0 9 * * 1',
      recipients: [
        ' Admin@Example.com ',
        'admin@example.com',
        'ops@example.com',
      ],
    });

    expect(schedule.recipients).toEqual([
      'admin@example.com',
      'ops@example.com',
    ]);
    expect(schedule.enabled).toBe(true);
    expect(schedule.nextRunAt).toBeInstanceOf(Date);
    expect(schedules).toHaveLength(1);

    const disabled = await service.createSchedule(manager, {
      type: 'orders',
      format: 'csv',
      cron: '0 9 * * 1',
      enabled: false,
    });
    expect(disabled.nextRunAt).toBeNull();

    await expect(
      service.createSchedule(manager, {
        type: 'payments',
        format: 'csv',
        cron: '0 9 * * 1',
      }),
    ).rejects.toThrow('You do not have access to this report type');
  });

  it('updates schedule state and enforces ownership', async () => {
    const schedule = createSchedule();
    const { service, schedules } = createService({ schedules: [schedule] });

    await expect(
      service.updateSchedule(otherManager, schedule.id, { enabled: false }),
    ).rejects.toThrow('You do not have access to this report schedule');

    const updated = await service.updateSchedule(manager, schedule.id, {
      enabled: false,
    });
    expect(updated.enabled).toBe(false);
    expect(updated.nextRunAt).toBeNull();

    const reenabled = await service.updateSchedule(manager, schedule.id, {
      enabled: true,
    });
    expect(reenabled.nextRunAt).toBeInstanceOf(Date);
    expect(schedules).toHaveLength(1);

    await expect(service.deleteSchedule(manager, schedule.id)).resolves.toEqual(
      { success: true },
    );
    expect(schedules).toHaveLength(0);
  });

  it('runs due schedules without consuming the user rate limit and passes recipients', async () => {
    const due = createSchedule({
      id: 'schedule-due',
      nextRunAt: new Date('2026-01-01T00:00:00Z'),
      recipients: ['ops@example.com'],
    });
    const { service, jobs, schedules, redisService } = createService({
      schedules: [due],
    });

    const created = await service.runDueSchedules();
    expect(created).toBe(1);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.userId).toBe(1);
    expect(jobs[0]?.recipients).toEqual(['ops@example.com']);
    expect(redisService.incrementWithTtl).not.toHaveBeenCalled();
    expect(redisService.setNx).toHaveBeenCalled();
    expect(redisService.del).toHaveBeenCalled();
    expect(schedules[0]?.lastRunAt).toBeInstanceOf(Date);
    expect(schedules[0]?.nextRunAt?.getTime()).toBeGreaterThan(Date.now());
  });

  it('skips due schedules when another instance holds the lock', async () => {
    const due = createSchedule({
      id: 'schedule-due',
      nextRunAt: new Date('2026-01-01T00:00:00Z'),
    });
    const { service, jobs, redisService } = createService({ schedules: [due] });
    redisService.setNx.mockResolvedValue(false);

    await expect(service.runDueSchedules()).resolves.toBe(0);
    expect(jobs).toHaveLength(0);
  });

  it('cleans up expired completed reports and their files', async () => {
    const old = createJob({
      id: 'job-old',
      status: 'completed',
      completedAt: new Date('2020-01-01T00:00:00Z'),
      fileKey: 'reports/1/job-old.xlsx',
    });
    const { service, jobs, storage } = createService({ jobs: [old] });

    await expect(service.cleanupExpiredReports()).resolves.toBe(1);
    expect(storage.deleteObject).toHaveBeenCalledWith('reports/1/job-old.xlsx');
    expect(jobs).toHaveLength(0);
  });
});
