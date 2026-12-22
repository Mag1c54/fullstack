import {
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { KafkaService } from '../kafka/kafka.module.js';
import { OutboxEvent } from './outbox-event.entity.js';
import { buildEventEnvelope } from '../../../contracts/src/index.js';

@Injectable()
export class OutboxPublisherService
  implements OnModuleInit, OnApplicationShutdown
{
  private readonly logger = new Logger('OutboxPublisher');
  private readonly pollIntervalMs: number;
  private readonly batchSize: number;
  private readonly leaseMs: number;
  private readonly enabled: boolean;
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly kafkaService: KafkaService,
    private readonly configService: ConfigService,
  ) {
    this.pollIntervalMs =
      configService.get<number>('outbox.pollIntervalMs') ?? 500;
    this.batchSize = configService.get<number>('outbox.batchSize') ?? 20;
    this.leaseMs = configService.get<number>('outbox.leaseMs') ?? 30_000;
    this.enabled = configService.get<boolean>('outbox.enabled') ?? true;
  }

  onModuleInit(): void {
    if (!this.enabled) {
      this.logger.warn('Outbox publisher is disabled (OUTBOX_ENABLED=false)');
      return;
    }
    this.timer = setInterval(() => {
      void this.pollOnce().catch((error: unknown) => {
        this.logger.error(
          JSON.stringify({
            event: 'outbox.poll_failed',
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      });
    }, this.pollIntervalMs);
    this.timer.unref?.();
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Selects a batch of pending outbox rows with a row-level pessimistic lock
   * and SKIP LOCKED so multiple publisher instances never process the same row.
   */
  async pollOnce(): Promise<number> {
    if (this.running) {
      return 0;
    }
    this.running = true;

    try {
      let processed = 0;

      await this.dataSource.transaction(async (manager) => {
        const now = new Date();
        const events = await manager
          .createQueryBuilder(OutboxEvent, 'event')
          .setLock('pessimistic_write')
          .setOnLocked('skip_locked')
          .where('event.published = false')
          .andWhere(
            '(event.processing = false OR event."processingUntil" IS NULL OR event."processingUntil" < :now)',
            { now },
          )
          .andWhere('event."nextAttemptAt" <= :now', { now })
          .orderBy('event."createdAt"', 'ASC')
          .take(this.batchSize)
          .getMany();

        for (const event of events) {
          processed += 1;
          event.processing = true;
          event.attempts += 1;
          event.processingUntil = new Date(Date.now() + this.leaseMs);
          await manager.save(event);

          try {
            const envelope = buildEventEnvelope(
              event.eventType,
              event.id,
              event.payload,
              {
                occurredAt: event.createdAt.toISOString(),
                traceId: event.traceId ?? undefined,
              },
            );
            const headers: Record<string, string> = {
              'x-event-id': event.id,
              'x-event-type': event.eventType,
            };
            if (event.traceId) {
              headers['x-trace-id'] = event.traceId;
            }
            await this.kafkaService.publish(
              event.eventType,
              event.aggregateId ?? event.id,
              envelope,
              headers,
            );

            event.published = true;
            event.publishedAt = new Date();
            event.processing = false;
            event.processingUntil = null;
            event.lastError = null;
            this.logger.log(
              JSON.stringify({
                event: 'outbox.published',
                outboxEventId: event.id,
                eventType: event.eventType,
                aggregateId: event.aggregateId,
                traceId: event.traceId ?? undefined,
              }),
            );
          } catch (error) {
            const message =
              error instanceof Error ? error.message : String(error);
            const attempts = Math.max(1, event.attempts);
            const delayMs = Math.min(60_000, 1000 * 2 ** Math.min(attempts, 6));
            event.processing = false;
            event.processingUntil = null;
            event.lastError = message.slice(0, 2000);
            event.nextAttemptAt = new Date(Date.now() + delayMs);
            this.logger.error(
              JSON.stringify({
                event: 'outbox.publish_failed',
                outboxEventId: event.id,
                eventType: event.eventType,
                attempts,
                retryInMs: delayMs,
                error: message,
              }),
            );
          }

          await manager.save(event);
        }
      });

      return processed;
    } finally {
      this.running = false;
    }
  }
}
