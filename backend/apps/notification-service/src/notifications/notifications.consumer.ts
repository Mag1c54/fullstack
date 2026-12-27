import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Consumer } from 'kafkajs';
import { listAllEventTopics } from '@app/contracts/index.js';
import { KafkaService } from '@app/common/kafka/kafka.module.js';
import { NotificationsService } from './notifications.service.js';

@Injectable()
export class NotificationsConsumer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('NotificationsConsumer');
  private consumer: Consumer | null = null;

  constructor(
    private readonly kafkaService: KafkaService,
    private readonly configService: ConfigService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.kafkaService.isEnabled()) {
      this.logger.warn('Kafka consumer is disabled (KAFKA_ENABLED=false)');
      return;
    }

    const groupId =
      this.configService.get<string>('kafka.groupId') ?? 'notification-service';
    const consumer = this.kafkaService.createConsumer(groupId, {
      sessionTimeout: 30_000,
      heartbeatInterval: 3_000,
    });
    this.consumer = consumer;

    try {
      await consumer.connect();
      const topics = listAllEventTopics();
      for (const topic of topics) {
        await consumer.subscribe({ topic, fromBeginning: false });
      }

      await consumer.run({
        eachMessage: async ({ topic, message }) => {
          const raw = message.value?.toString() ?? '';
          try {
            await this.notificationsService.handleKafkaMessage(topic, raw);
          } catch (error) {
            this.logger.error(
              JSON.stringify({
                event: 'notification.kafka_message_failed',
                topic,
                error: error instanceof Error ? error.message : String(error),
              }),
            );
            throw error;
          }
        },
      });

      this.logger.log(
        JSON.stringify({
          event: 'kafka.consumer.started',
          groupId,
          topics,
        }),
      );
    } catch (error) {
      this.logger.error(
        JSON.stringify({
          event: 'kafka.consumer.failed',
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
        `Kafka consumer disconnect failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    this.consumer = null;
  }
}
