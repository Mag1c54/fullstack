import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import type { Queue } from 'bullmq';
import { createHash } from 'node:crypto';
import { IsNull, Repository } from 'typeorm';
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
import { NotificationDelivery } from './notification-delivery.entity.js';
import { Notification } from './notification.entity.js';
import { NotificationsStreamService } from './notifications-stream.service.js';
import {
  buildNotificationJobId,
  type NotificationJobData,
} from './notifications.types.js';

export interface CreateNotificationInput {
  userId: number;
  type: string;
  title: string;
  body: string;
  data?: Record<string, unknown> | null;
  dedupeKey?: string;
}

const RETRY_KEY_PREFIX = 'notification:retry:';
const DLQ_RECORD_PREFIX = 'notification:dlq:';
const DLQ_RECORD_TTL_SECONDS = 7 * 24 * 60 * 60;

function asDisplayString(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return '';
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
    @Optional()
    @InjectRepository(Notification)
    private readonly notificationsRepository?: Repository<Notification>,
    @Optional()
    @InjectRepository(NotificationDelivery)
    private readonly deliveriesRepository?: Repository<NotificationDelivery>,
    @Optional()
    private readonly streamService?: NotificationsStreamService,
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
        await this.recordMalformed(topic, raw);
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
      await this.recordMalformed(topic, raw);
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
      const dlqTopic = buildDlqTopic(envelope.eventType);
      await this.recordDlq(
        envelope,
        dlqTopic,
        `retry attempt ${attempt} out of range`,
      );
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

    const baseKey = `${NOTIFICATION_IDEMPOTENCY_PREFIX}${envelope.eventId}`;
    const baseAccepted = await this.redisService.getRaw(baseKey);
    if (baseAccepted === null) {
      this.logger.warn(
        JSON.stringify({
          event: 'notification.retry_without_base',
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
      await this.enqueue(envelope, attempt, delayMs);
    } catch (error) {
      await this.redisService.del(retryKey).catch(() => undefined);
      throw error;
    }
  }

  private async enqueue(
    envelope: EventEnvelope<Record<string, unknown>>,
    attempt: number,
    delayMs = 0,
  ): Promise<void> {
    const jobId = buildNotificationJobId(
      envelope.eventType,
      envelope.eventId,
      attempt,
    );
    const data: NotificationJobData = { envelope, attempt };
    await this.queue.add('notification-event', data, {
      jobId,
      attempts: 1,
      ...(delayMs > 0 ? { delay: delayMs } : {}),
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
        delayMs,
      }),
    );
  }

  /**
   * Persists a notification for a user (deduplicated), writes the in-app
   * delivery record and pushes it through the SSE stream.
   */
  async createNotification(
    input: CreateNotificationInput,
  ): Promise<Notification | null> {
    if (!this.notificationsRepository) {
      return null;
    }

    const dedupeKey =
      input.dedupeKey ??
      `manual:${input.userId}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
    const existing = await this.notificationsRepository.findOne({
      where: { dedupeKey },
    });
    if (existing) {
      return existing;
    }

    const notification = this.notificationsRepository.create({
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      data: input.data ?? null,
      readAt: null,
      dedupeKey,
    });
    let saved: Notification;
    try {
      if (this.deliveriesRepository) {
        saved = await this.notificationsRepository.manager.transaction(
          async (manager) => {
            const created = await manager.save(notification);
            const delivery = manager.create(NotificationDelivery, {
              notificationId: created.id,
              channel: 'in_app',
              target: null,
              status: 'sent',
              providerMessageId: null,
              error: null,
              attempts: 1,
            });
            await manager.save(delivery);
            return created;
          },
        );
      } else {
        saved = await this.notificationsRepository.save(notification);
      }
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        const duplicate = await this.notificationsRepository.findOne({
          where: { dedupeKey },
        });
        if (duplicate) {
          return duplicate;
        }
      }
      throw error;
    }

    const unreadCount = await this.notificationsRepository.count({
      where: { userId: input.userId, readAt: IsNull() },
    });
    this.streamService?.emitNotification(input.userId, {
      id: saved.id,
      type: saved.type,
      title: saved.title,
      body: saved.body,
      data: saved.data,
      createdAt: saved.createdAt.toISOString(),
      unreadCount,
    });

    return saved;
  }

  /**
   * Notification delivery. Returns normally on success; throwing from here
   * triggers the retry topic / DLQ progression.
   */
  async deliver(
    envelope: EventEnvelope<Record<string, unknown>>,
  ): Promise<void> {
    const payload = envelope.payload;
    const recipientCandidate =
      payload.userId ?? payload.recipientUserId ?? payload.user_id;
    const recipientUserId =
      typeof recipientCandidate === 'number'
        ? recipientCandidate
        : typeof recipientCandidate === 'string' &&
            /^\d+$/.test(recipientCandidate)
          ? Number(recipientCandidate)
          : null;

    let summary: { title: string; body: string } | null = null;

    switch (envelope.eventType) {
      case 'employee.created':
      case 'employee.created.v1':
        summary = {
          title: 'Новый сотрудник',
          body: `Добавлен сотрудник ${asDisplayString(payload.name || payload.employeeId)}`.trim(),
        };
        this.logger.log(
          JSON.stringify({
            event: 'notification.delivered',
            notificationType: envelope.eventType,
            employeeId: payload.employeeId,
            email: payload.email,
            traceId: envelope.traceId,
          }),
        );
        break;
      case 'employee.updated':
      case 'employee.updated.v1':
      case 'employee.deleted':
      case 'employee.deleted.v1':
        summary = {
          title: 'Изменение сотрудника',
          body: `Событие ${envelope.eventType} для сотрудника ${asDisplayString(payload.employeeId)}`,
        };
        this.logger.log(
          JSON.stringify({
            event: 'notification.delivered',
            notificationType: envelope.eventType,
            employeeId: payload.employeeId,
            traceId: envelope.traceId,
          }),
        );
        break;
      case 'task.created':
      case 'task.created.v1':
      case 'task.updated':
      case 'task.updated.v1':
      case 'task.deleted':
      case 'task.deleted.v1':
        summary = {
          title: 'Задача обновлена',
          body:
            asDisplayString(payload.title) ||
            `Задача ${asDisplayString(payload.taskId)}`,
        };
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
        break;
      case 'order.paid.v1':
      case 'order.paid':
        summary = {
          title: 'Заказ оплачен',
          body: `Заказ ${asDisplayString(payload.orderNumber || payload.orderId)} успешно оплачен`,
        };
        break;
      case 'payment.succeeded.v1':
      case 'payment.succeeded':
        summary = {
          title: 'Платёж получен',
          body: `Платёж на сумму ${asDisplayString(payload.amountMinor)} принят`,
        };
        break;
      case 'payment.refunded.v1':
      case 'payment.refunded':
        summary = {
          title: 'Возврат платежа',
          body: `Возврат по платежу ${asDisplayString(payload.paymentId)} выполнен`,
        };
        break;
      case 'notification.created.v1':
      case 'notification.created':
        summary = {
          title: asDisplayString(payload.title) || 'Новое уведомление',
          body: asDisplayString(payload.body),
        };
        break;
      default:
        this.logger.warn(
          JSON.stringify({
            event: 'notification.unknown_type',
            eventType: envelope.eventType,
            eventId: envelope.eventId,
          }),
        );
        return;
    }

    if (recipientUserId && recipientUserId > 0 && summary) {
      await this.createNotification({
        userId: recipientUserId,
        type: envelope.eventType,
        title: summary.title,
        body: summary.body,
        data: payload,
        dedupeKey: `event:${envelope.eventId}:${recipientUserId}`,
      });
      this.logger.log(
        JSON.stringify({
          event: 'notification.persisted',
          eventType: envelope.eventType,
          eventId: envelope.eventId,
          userId: recipientUserId,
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

  private async recordMalformed(topic: string, raw: string): Promise<void> {
    const hash = createHash('sha256').update(raw).digest('hex');
    try {
      await this.redisService.set(
        `${DLQ_RECORD_PREFIX}malformed:${hash}`,
        {
          topic,
          eventType: null,
          eventId: null,
          reason: 'malformed message',
          rawSnippet: raw.slice(0, 500),
          failedAt: new Date().toISOString(),
        },
        DLQ_RECORD_TTL_SECONDS,
      );
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: 'notification.dlq_record_failed',
          topic,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === '23505'
    );
  }
}
