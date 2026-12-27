import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Consumer } from 'kafkajs';
import { createHash } from 'node:crypto';
import { BASE_EVENT_TOPICS } from '@app/contracts/index.js';
import { parseEventEnvelope } from '@app/contracts/index.js';
import { KafkaService } from '@app/common/kafka/kafka.module.js';
import { RedisService } from '@app/common/redis/redis.service.js';
import { WebhooksService } from './webhooks.service.js';

@Injectable()
export class WebhooksConsumer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('WebhooksConsumer');
  private consumer: Consumer | null = null;

  constructor(
    private readonly kafkaService: KafkaService,
    private readonly configService: ConfigService,
    private readonly webhooksService: WebhooksService,
    private readonly redisService: RedisService,
  ) {}

  private async recordMalformed(topic: string, raw: string): Promise<void> {
    this.logger.error(
      JSON.stringify({
        event: 'webhook.kafka.malformed',
        topic,
        rawSnippet: raw.slice(0, 200),
      }),
    );
    const hash = createHash('sha256').update(raw).digest('hex');
    try {
      await this.redisService.set(
        `webhook:dlq:malformed:${hash}`,
        {
          topic,
          reason: 'malformed message',
          rawSnippet: raw.slice(0, 500),
          failedAt: new Date().toISOString(),
        },
        7 * 24 * 60 * 60,
      );
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: 'webhook.kafka.dlq_record_failed',
          topic,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  async onModuleInit(): Promise<void> {
    if (!this.kafkaService.isEnabled()) {
      return;
    }
    const baseGroup =
      this.configService.get<string>('kafka.groupId') ?? 'notification-service';
    const groupId = `${baseGroup}-webhooks`;
    const consumer = this.kafkaService.createConsumer(groupId, {
      sessionTimeout: 30_000,
      heartbeatInterval: 3_000,
    });
    this.consumer = consumer;

    try {
      await consumer.connect();
      for (const topic of BASE_EVENT_TOPICS) {
        await consumer.subscribe({ topic, fromBeginning: false });
      }
      await consumer.run({
        eachMessage: async ({ topic, message }) => {
          const raw = message.value?.toString() ?? '';
          const envelope = parseEventEnvelope(raw);
          if (!envelope) {
            await this.recordMalformed(topic, raw);
            return;
          }
          try {
            await this.webhooksService.dispatch({
              eventId: envelope.eventId,
              type: envelope.eventType,
              payload: envelope.payload,
              source: topic,
            });
          } catch (error) {
            this.logger.warn(
              JSON.stringify({
                event: 'webhook.kafka.dispatch_failed',
                topic,
                eventId: envelope.eventId,
                error: error instanceof Error ? error.message : String(error),
              }),
            );
          }
        },
      });
      this.logger.log(
        JSON.stringify({
          event: 'kafka.webhooks_consumer.started',
          groupId,
          topics: BASE_EVENT_TOPICS,
        }),
      );
    } catch (error) {
      this.logger.error(
        JSON.stringify({
          event: 'kafka.webhooks_consumer.failed',
          groupId,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.consumer) {
      return;
    }
    try {
      await this.consumer.disconnect();
    } catch (error) {
      this.logger.warn(
        `Kafka webhooks consumer disconnect failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    this.consumer = null;
  }
}
