import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { KafkaService } from '../kafka/kafka.module.js';
import type { OutboxEvent } from './outbox-event.entity.js';
import { OutboxPublisherService } from './outbox-publisher.service.js';

function createEvent(overrides: Partial<OutboxEvent> = {}): OutboxEvent {
  return {
    id: 'outbox-1',
    eventType: 'task.created.v1',
    aggregateType: 'task',
    aggregateId: '7',
    payload: { taskId: 7, title: 'Prepare report' },
    traceId: 'trace-1',
    published: false,
    processing: false,
    processingUntil: null,
    nextAttemptAt: new Date(Date.now() - 1000),
    attempts: 0,
    lastError: null,
    publishedAt: null,
    createdAt: new Date('2026-01-01T10:00:00.000Z'),
    updatedAt: new Date('2026-01-01T10:00:00.000Z'),
    ...overrides,
  };
}

describe('OutboxPublisherService', () => {
  let queryBuilder: {
    setLock: ReturnType<typeof vi.fn>;
    setOnLocked: ReturnType<typeof vi.fn>;
    where: ReturnType<typeof vi.fn>;
    andWhere: ReturnType<typeof vi.fn>;
    orderBy: ReturnType<typeof vi.fn>;
    take: ReturnType<typeof vi.fn>;
    getMany: ReturnType<typeof vi.fn>;
  };
  let manager: {
    createQueryBuilder: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let dataSource: { transaction: ReturnType<typeof vi.fn> };
  let kafkaService: { publish: ReturnType<typeof vi.fn> };
  let service: OutboxPublisherService;

  beforeEach(() => {
    queryBuilder = {
      setLock: vi.fn().mockReturnThis(),
      setOnLocked: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      take: vi.fn().mockReturnThis(),
      getMany: vi.fn().mockResolvedValue([]),
    };
    manager = {
      createQueryBuilder: vi.fn(() => queryBuilder),
      save: vi.fn(async (entity: OutboxEvent) => entity),
    };
    dataSource = {
      transaction: vi.fn(
        async (callback: (value: typeof manager) => Promise<void>) =>
          callback(manager),
      ),
    };
    kafkaService = { publish: vi.fn().mockResolvedValue(undefined) };
    const configValues: Record<string, unknown> = {
      'outbox.pollIntervalMs': 500,
      'outbox.batchSize': 20,
      'outbox.leaseMs': 30_000,
      'outbox.enabled': true,
    };
    const configService = {
      get: vi.fn((key: string) => configValues[key]),
    };

    service = new OutboxPublisherService(
      dataSource as unknown as DataSource,
      kafkaService as unknown as KafkaService,
      configService as unknown as ConfigService,
    );
  });

  it('queries pending rows with pessimistic_write, SKIP LOCKED and quoted camelCase columns', async () => {
    queryBuilder.getMany.mockResolvedValue([createEvent()]);

    await service.pollOnce();

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(manager.createQueryBuilder).toHaveBeenCalledWith(
      expect.any(Function),
      'event',
    );
    expect(queryBuilder.setLock).toHaveBeenCalledWith('pessimistic_write');
    expect(queryBuilder.setOnLocked).toHaveBeenCalledWith('skip_locked');
    expect(queryBuilder.where).toHaveBeenCalledWith('event.published = false');
    expect(queryBuilder.andWhere).toHaveBeenNthCalledWith(
      1,
      '(event.processing = false OR event."processingUntil" IS NULL OR event."processingUntil" < :now)',
      { now: expect.any(Date) },
    );
    expect(queryBuilder.andWhere).toHaveBeenNthCalledWith(
      2,
      'event."nextAttemptAt" <= :now',
      { now: expect.any(Date) },
    );
    expect(queryBuilder.orderBy).toHaveBeenCalledWith(
      'event."createdAt"',
      'ASC',
    );
    expect(queryBuilder.take).toHaveBeenCalledWith(20);
    expect(queryBuilder.getMany).toHaveBeenCalledTimes(1);
  });

  it('publishes the event envelope with trace metadata and marks the row published', async () => {
    const event = createEvent();
    queryBuilder.getMany.mockResolvedValue([event]);

    await expect(service.pollOnce()).resolves.toBe(1);

    expect(kafkaService.publish).toHaveBeenCalledTimes(1);
    expect(kafkaService.publish).toHaveBeenCalledWith(
      'task.created.v1',
      '7',
      expect.objectContaining({
        eventId: 'outbox-1',
        eventType: 'task.created.v1',
        version: 1,
        traceId: 'trace-1',
        occurredAt: '2026-01-01T10:00:00.000Z',
        payload: { taskId: 7, title: 'Prepare report' },
      }),
      {
        'x-event-id': 'outbox-1',
        'x-event-type': 'task.created.v1',
        'x-trace-id': 'trace-1',
      },
    );
    expect(event).toMatchObject({
      published: true,
      processing: false,
      processingUntil: null,
      attempts: 1,
      lastError: null,
    });
    expect(event.publishedAt).toBeInstanceOf(Date);
    expect(manager.save).toHaveBeenCalledTimes(2);
  });

  it('keeps the row unpublished with exponential backoff when publishing fails', async () => {
    const event = createEvent();
    queryBuilder.getMany.mockResolvedValue([event]);
    kafkaService.publish.mockRejectedValue(new Error('broker down'));

    await expect(service.pollOnce()).resolves.toBe(1);

    expect(event.published).toBe(false);
    expect(event.processing).toBe(false);
    expect(event.processingUntil).toBeNull();
    expect(event.attempts).toBe(1);
    expect(event.lastError).toBe('broker down');
    expect(event.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    expect(manager.save).toHaveBeenCalledTimes(2);
  });
});
