import type { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { KafkaService } from '@app/common/kafka/kafka.module.js';
import type { RedisService } from '@app/common/redis/redis.service.js';
import type { Queue } from 'bullmq';
import { NotificationsService } from './notifications.service.js';
import type { NotificationJobData } from './notifications.types.js';

function envelope(eventId = 'ev-1', eventType = 'task.created.v1') {
  return {
    eventId,
    eventType,
    version: 1,
    occurredAt: '2026-01-01T10:00:00.000Z',
    traceId: 'trace-1',
    payload: { taskId: 7, title: 'Prepare report' },
  };
}

describe('NotificationsService', () => {
  let redisService: {
    setNx: ReturnType<typeof vi.fn>;
    set: ReturnType<typeof vi.fn>;
    del: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
    getRaw: ReturnType<typeof vi.fn>;
  };
  let kafkaService: {
    publish: ReturnType<typeof vi.fn>;
    publishBatch: ReturnType<typeof vi.fn>;
  };
  let queue: { add: ReturnType<typeof vi.fn> };
  let service: NotificationsService;

  beforeEach(() => {
    redisService = {
      setNx: vi.fn().mockResolvedValue(true),
      set: vi.fn().mockResolvedValue(undefined),
      del: vi.fn().mockResolvedValue(1),
      get: vi.fn().mockResolvedValue(null),
      getRaw: vi.fn().mockResolvedValue('task.created.v1'),
    };
    kafkaService = {
      publish: vi.fn().mockResolvedValue(undefined),
      publishBatch: vi.fn().mockResolvedValue(undefined),
    };
    queue = { add: vi.fn().mockResolvedValue({ id: 'job' }) };
    const configValues: Record<string, unknown> = {
      'notification.retryDelaysMs': [1000, 5000, 15000],
      'notification.idempotencyTtlSeconds': 86400,
    };
    const configService = {
      get: vi.fn((key: string) => configValues[key]),
    };

    service = new NotificationsService(
      queue as unknown as Queue<NotificationJobData>,
      redisService as unknown as RedisService,
      kafkaService as unknown as KafkaService,
      configService as unknown as ConfigService,
    );
  });

  it('uses atomic SET NX idempotency and deterministic jobId for base events', async () => {
    const seen = new Set<string>();
    redisService.setNx.mockImplementation(async (key: string) => {
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
    const raw = JSON.stringify(envelope());

    await service.handleKafkaMessage('task.created.v1', raw);
    await service.handleKafkaMessage('task.created.v1', raw);

    expect(redisService.setNx).toHaveBeenCalledWith(
      'notification:event:ev-1',
      'task.created.v1',
      86400,
    );
    expect(redisService.setNx).toHaveBeenCalledTimes(2);
    expect(queue.add).toHaveBeenCalledTimes(1);
    expect(queue.add).toHaveBeenCalledWith(
      'notification-event',
      expect.objectContaining({ attempt: 0 }),
      expect.objectContaining({
        jobId: 'notification-event-task.created.v1-ev-1-a0',
        attempts: 1,
        removeOnFail: true,
      }),
    );
  });

  it('suppresses a duplicate and releases the idempotency key if enqueue fails', async () => {
    redisService.setNx.mockResolvedValueOnce(false);
    await service.handleKafkaMessage(
      'task.created.v1',
      JSON.stringify(envelope()),
    );
    expect(queue.add).not.toHaveBeenCalled();

    redisService.setNx.mockResolvedValueOnce(true);
    queue.add.mockRejectedValueOnce(new Error('redis unavailable'));
    await expect(
      service.handleKafkaMessage(
        'task.created.v1',
        JSON.stringify(envelope('ev-2')),
      ),
    ).rejects.toThrow('redis unavailable');
    expect(redisService.del).toHaveBeenCalledWith('notification:event:ev-2');
  });

  it('publishes failed jobs to retry.1..retry.3 and then to the DLQ', async () => {
    const base = envelope('ev-retry');

    await service.handleJobFailure(base, 0, new Error('delivery failed #1'));
    expect(kafkaService.publish).toHaveBeenLastCalledWith(
      'task.created.v1.retry.1',
      'ev-retry',
      base,
      expect.objectContaining({
        'x-attempt': '1',
        'x-trace-id': 'trace-1',
      }),
    );

    await service.handleJobFailure(base, 1, new Error('delivery failed #2'));
    expect(kafkaService.publish).toHaveBeenLastCalledWith(
      'task.created.v1.retry.2',
      'ev-retry',
      base,
      expect.objectContaining({ 'x-attempt': '2' }),
    );

    await service.handleJobFailure(base, 2, new Error('delivery failed #3'));
    expect(kafkaService.publish).toHaveBeenLastCalledWith(
      'task.created.v1.retry.3',
      'ev-retry',
      base,
      expect.objectContaining({ 'x-attempt': '3' }),
    );
    expect(redisService.set).not.toHaveBeenCalled();

    await service.handleJobFailure(base, 3, new Error('delivery exhausted'));
    expect(kafkaService.publish).toHaveBeenLastCalledWith(
      'task.created.v1.dlq',
      'ev-retry',
      base,
      expect.objectContaining({ 'x-attempt': '4', 'x-trace-id': 'trace-1' }),
    );
    expect(redisService.set).toHaveBeenCalledWith(
      'notification:dlq:ev-retry',
      expect.objectContaining({
        topic: 'task.created.v1.dlq',
        eventType: 'task.created.v1',
        eventId: 'ev-retry',
        reason: 'delivery exhausted',
      }),
      7 * 24 * 60 * 60,
    );
  });

  it('schedules retry topic events as delayed jobs with attempt-scoped jobId', async () => {
    const raw = JSON.stringify(envelope('ev-3'));

    await service.handleKafkaMessage('task.created.v1.retry.2', raw);
    expect(redisService.getRaw).toHaveBeenCalledWith('notification:event:ev-3');
    expect(redisService.setNx).toHaveBeenCalledWith(
      'notification:retry:task.created.v1:ev-3:2',
      '1',
      86400,
    );
    expect(queue.add).toHaveBeenCalledWith(
      'notification-event',
      expect.objectContaining({ attempt: 2 }),
      expect.objectContaining({
        jobId: 'notification-event-task.created.v1-ev-3-a2',
        delay: 5000,
        removeOnFail: true,
      }),
    );

    queue.add.mockClear();
    redisService.setNx.mockResolvedValueOnce(false);
    await service.handleKafkaMessage('task.created.v1.retry.2', raw);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('ignores retry events whose base event was not accepted', async () => {
    redisService.getRaw.mockResolvedValueOnce(null);
    await service.handleKafkaMessage(
      'task.created.v1.retry.1',
      JSON.stringify(envelope('ev-orphan')),
    );
    expect(redisService.setNx).not.toHaveBeenCalled();
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('records out-of-range retry attempts in the DLQ', async () => {
    await service.handleKafkaMessage(
      'task.created.v1.retry.4',
      JSON.stringify(envelope('ev-range')),
    );
    expect(redisService.set).toHaveBeenCalledWith(
      'notification:dlq:ev-range',
      expect.objectContaining({
        topic: 'task.created.v1.dlq',
        reason: 'retry attempt 4 out of range',
      }),
      7 * 24 * 60 * 60,
    );
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('records DLQ messages in Redis and records malformed messages', async () => {
    await service.handleKafkaMessage(
      'task.created.v1.dlq',
      JSON.stringify(envelope('ev-dlq')),
    );
    expect(redisService.set).toHaveBeenCalledWith(
      'notification:dlq:ev-dlq',
      expect.objectContaining({
        topic: 'task.created.v1.dlq',
        eventId: 'ev-dlq',
      }),
      expect.any(Number),
    );

    redisService.set.mockClear();
    await expect(
      service.handleKafkaMessage('task.created.v1', 'not-json'),
    ).resolves.toBeUndefined();
    expect(redisService.set).toHaveBeenCalledWith(
      expect.stringMatching(/^notification:dlq:malformed:/),
      expect.objectContaining({
        topic: 'task.created.v1',
        reason: 'malformed message',
        rawSnippet: 'not-json',
      }),
      expect.any(Number),
    );

    redisService.set.mockClear();
    await expect(
      service.handleKafkaMessage('task.created.v1.dlq', 'not-json'),
    ).resolves.toBeUndefined();
    expect(redisService.set).toHaveBeenCalledWith(
      expect.stringMatching(/^notification:dlq:malformed:/),
      expect.objectContaining({
        topic: 'task.created.v1.dlq',
        reason: 'malformed message',
      }),
      expect.any(Number),
    );
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('does not overwrite an existing DLQ record with the generic message reason', async () => {
    redisService.get.mockResolvedValueOnce({
      topic: 'task.created.v1.dlq',
      eventType: 'task.created.v1',
      eventId: 'ev-dlq',
      reason: 'delivery exhausted',
    });

    await service.handleKafkaMessage(
      'task.created.v1.dlq',
      JSON.stringify(envelope('ev-dlq')),
    );

    expect(redisService.get).toHaveBeenCalledWith('notification:dlq:ev-dlq');
    expect(redisService.set).not.toHaveBeenCalled();
  });
});
