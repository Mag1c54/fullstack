import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import {
  MAX_RETRY_ATTEMPTS,
  buildDlqTopic,
  buildRetryTopic,
  isDlqTopic,
  parseEventEnvelope,
  parseRetryAttempt,
  type EventEnvelope,
} from '@app/contracts/index.js';
import { KafkaService } from '@app/common/kafka/kafka.module.js';
import {
  NOTIFICATIONS_QUEUE,
  NOTIFICATION_IDEMPOTENCY_PREFIX,
} from '@app/common/redis/redis.constants.js';
import { RedisService } from '@app/common/redis/redis.service.js';
import { getTraceId } from '@app/common/tracing/trace-context.js';
import {
  buildNotificationJobId,
  type NotificationJobData,
} from './notifications.types.js';

const RETRY_KEY_PREFIX = 'notification:retry:';
const DLQ_RECORD_PREFIX = 'notification:dlq:';
const DLQ_RECORD_TTL_SECONDS = 7 * 24 * 60 * 60;

function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');
  private readonly retryDelaysMs: number[];
  private readonly idempotencyTtlSeconds: number;

  constructor(
    @InjectQueue(NOTIFICATIONS_QUEUE)
    private readonly queue: Queue<NotificationJobData>,
    private readonly redisService: RedisService,
    private readonly kafkaService: KafkaService,
    configService: ConfigService,
  ) {
    this.retryDelaysMs = configService.get<number[]>(
      'notification.retryDelaysMs',
    ) ?? [1000, 5000, 15000];
    this.idempotencyTtlSeconds =
      configService.get<number>('notification.idempotencyTtlSeconds') ??
      24 * 60 * 60;
  }

  /**
   * Entry point for every Kafka message consumed from base, retry and DLQ topics.
   */
  async handleKafkaMessage(topic: string, raw: string): Promise<void> {
    const envelope = parseEventEnvelope(raw);

    if (isDlqTopic(topic)) {
      if (!envelope) {
        this.logger.error(
          JSON.stringify({ event: 'notification.dlq_malformed', topic }),
        );
        return;
      }
      await this.recordDlqIfAbsent(envelope, topic, 'dlq-message');
      this.logger.error(
        JSON.stringify({
          event: 'notification.dlq',
          topic,
          eventType: envelope.eventType,
          eventId: envelope.eventId,
          traceId: envelope.traceId,
        }),
      );
      return;
    }

    if (!envelope) {
      this.logger.error(
        JSON.stringify({ event: 'notification.invalid_message', topic }),
      );
      return;
    }

    const retryAttempt = parseRetryAttempt(topic);
    if (retryAttempt === null) {
      await this.handleBaseEvent(envelope);
      return;
    }

    await this.handleRetryEvent(envelope, retryAttempt);
  }

  private async handleBaseEvent(
    envelope: EventEnvelope<Record<string, unknown>>,
  ): Promise<void> {
    const idempotencyKey = `${NOTIFICATION_IDEMPOTENCY_PREFIX}${envelope.eventId}`;
    const acquired = await this.redisService.setNx(
      idempotencyKey,
      envelope.eventType,
      this.idempotencyTtlSeconds,
    );

    if (!acquired) {
      this.logger.log(
        JSON.stringify({
          event: 'notification.duplicate_skipped',
          eventType: envelope.eventType,
          eventId: envelope.eventId,
        }),
      );
      return;
    }

    try {
      await this.enqueue(envelope, 0);
    } catch (error) {
      // Release the idempotency key so Kafka redelivery can process the event.
      await this.redisService.del(idempotencyKey).catch(() => undefined);
      throw error;
    }
  }

  private async handleRetryEvent(
    envelope: EventEnvelope<Record<string, unknown>>,
    attempt: number,
  ): Promise<void> {
    if (attempt > MAX_RETRY_ATTEMPTS) {
      this.logger.warn(
        JSON.stringify({
          event: 'notification.retry_attempt_out_of_range',
          eventType: envelope.eventType,
          eventId: envelope.eventId,
          attempt,
        }),
      );
      return;
    }

    const retryKey = `${RETRY_KEY_PREFIX}${envelope.eventType}:${envelope.eventId}:${attempt}`;
    const acquired = await this.redisService.setNx(
      retryKey,
      '1',
      this.idempotencyTtlSeconds,
    );
    if (!acquired) {
      this.logger.log(
        JSON.stringify({
          event: 'notification.retry_duplicate_skipped',
          eventType: envelope.eventType,
          eventId: envelope.eventId,
          attempt,
        }),
      );
      return;
    }

    try {
      const delayMs = this.retryDelaysMs[attempt - 1] ?? 1000;
      await sleep(delayMs);
      await this.enqueue(envelope, attempt);
    } catch (error) {
      await this.redisService.del(retryKey).catch(() => undefined);
      throw error;
    }
  }

  private async enqueue(
    envelope: EventEnvelope<Record<string, unknown>>,
    attempt: number,
  ): Promise<void> {
    const jobId = buildNotificationJobId(envelope.eventType, envelope.eventId);
    const data: NotificationJobData = { envelope, attempt };
    await this.queue.add('notification-event', data, {
      jobId,
      attempts: 1,
      removeOnComplete: { count: 100 },
      removeOnFail: true,
    });
    this.logger.log(
      JSON.stringify({
        event: 'job.added',
        jobId,
        eventType: envelope.eventType,
        eventId: envelope.eventId,
        attempt,
      }),
    );
  }

  /**
   * Simulated notification delivery. Returns normally on success; throwing
   * from here triggers the retry topic / DLQ progression.
   */
  deliver(envelope: EventEnvelope<Record<string, unknown>>): void {
    const payload = envelope.payload;

    switch (envelope.eventType) {
      case 'employee.created':
      case 'employee.created.v1':
        this.logger.log(
          JSON.stringify({
            event: 'notification.delivered',
            notificationType: envelope.eventType,
            employeeId: payload.employeeId,
            email: payload.email,
            traceId: envelope.traceId,
          }),
        );
        return;
      case 'employee.updated':
      case 'employee.updated.v1':
      case 'employee.deleted':
      case 'employee.deleted.v1':
        this.logger.log(
          JSON.stringify({
            event: 'notification.delivered',
            notificationType: envelope.eventType,
            employeeId: payload.employeeId,
            traceId: envelope.traceId,
          }),
        );
        return;
      case 'task.created':
      case 'task.created.v1':
      case 'task.updated':
      case 'task.updated.v1':
      case 'task.deleted':
      case 'task.deleted.v1':
        this.logger.log(
          JSON.stringify({
            event: 'notification.delivered',
            notificationType: envelope.eventType,
            taskId: payload.taskId,
            assignedEmployeeId: payload.assignedEmployeeId,
            title: payload.title,
            traceId: envelope.traceId,
          }),
        );
        return;
      default:
        this.logger.warn(
          JSON.stringify({
            event: 'notification.unknown_type',
            eventType: envelope.eventType,
            eventId: envelope.eventId,
          }),
        );
    }
  }

  /**
   * Called by the BullMQ processor when delivery fails. Schedules the next
   * retry topic (attempts 1..3) or publishes to the DLQ after exhaustion.
   */
  async handleJobFailure(
    envelope: EventEnvelope<Record<string, unknown>>,
    attempt: number,
    error: unknown,
  ): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);
    const nextAttempt = attempt + 1;
    const headers: Record<string, string> = {
      'x-event-id': envelope.eventId,
      'x-event-type': envelope.eventType,
      'x-attempt': String(nextAttempt),
    };
    const traceId = envelope.traceId ?? getTraceId();
    if (traceId) {
      headers['x-trace-id'] = traceId;
    }

    if (nextAttempt <= MAX_RETRY_ATTEMPTS) {
      const retryTopic = buildRetryTopic(envelope.eventType, nextAttempt);
      await this.kafkaService.publish(
        retryTopic,
        envelope.eventId,
        envelope,
        headers,
      );
      this.logger.warn(
        JSON.stringify({
          event: 'notification.retry_scheduled',
          eventType: envelope.eventType,
          eventId: envelope.eventId,
          attempt: nextAttempt,
          topic: retryTopic,
          error: message,
        }),
      );
      return;
    }

    const dlqTopic = buildDlqTopic(envelope.eventType);
    await this.kafkaService.publish(
      dlqTopic,
      envelope.eventId,
      envelope,
      headers,
    );
    await this.recordDlq(envelope, dlqTopic, message);
    this.logger.error(
      JSON.stringify({
        event: 'notification.dlq',
        topic: dlqTopic,
        eventType: envelope.eventType,
        eventId: envelope.eventId,
        attempts: nextAttempt - 1,
        error: message,
      }),
    );
  }

  /**
   * DLQ messages are also consumed by this service after handleJobFailure has
   * already stored the detailed failure reason. Preserve that record and only
   * write the generic fallback when the key is missing.
   */
  private async recordDlqIfAbsent(
    envelope: EventEnvelope<Record<string, unknown>>,
    topic: string,
    reason: string,
  ): Promise<void> {
    const key = `${DLQ_RECORD_PREFIX}${envelope.eventId}`;
    let existing: unknown = null;
    try {
      existing = await this.redisService.get(key);
    } catch {
      existing = null;
    }
    if (existing !== null) {
      return;
    }
    await this.recordDlq(envelope, topic, reason);
  }

  private async recordDlq(
    envelope: EventEnvelope<Record<string, unknown>>,
    topic: string,
    reason: string,
  ): Promise<void> {
    try {
      await this.redisService.set(
        `${DLQ_RECORD_PREFIX}${envelope.eventId}`,
        {
          topic,
          eventType: envelope.eventType,
          eventId: envelope.eventId,
          reason,
          failedAt: new Date().toISOString(),
        },
        DLQ_RECORD_TTL_SECONDS,
      );
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: 'notification.dlq_record_failed',
          eventId: envelope.eventId,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }
}
