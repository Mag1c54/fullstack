import {
  Global,
  Injectable,
  Logger,
  Module,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CompressionTypes, Kafka, logLevel } from 'kafkajs';
import type { Consumer, ConsumerConfig, Producer } from 'kafkajs';

export interface KafkaMessageHeaders {
  [key: string]: string;
}

@Injectable()
export class KafkaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Kafka');
  private readonly kafka: Kafka;
  private readonly producer: Producer;
  private readonly enabled: boolean;
  private producerConnected = false;

  constructor(private readonly configService: ConfigService) {
    this.enabled = configService.get<boolean>('kafka.enabled') ?? false;
    const brokers = configService.get<string[]>('kafka.brokers') ?? ['localhost:9092'];
    const clientId = configService.get<string>('kafka.clientId') ?? 'fullstack-service';

    this.kafka = new Kafka({
      clientId,
      brokers,
      logLevel: logLevel.NOTHING,
      retry: {
        retries: 5,
        initialRetryTime: 300,
        maxRetryTime: 5_000,
      },
    });
    this.producer = this.kafka.producer({
      allowAutoTopicCreation: false,
      idempotent: true,
      maxInFlightRequests: 1,
      retry: {
        retries: 5,
      },
    });
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  getClient(): Kafka {
    return this.kafka;
  }

  createConsumer(groupId: string, overrides: Partial<ConsumerConfig> = {}): Consumer {
    return this.kafka.consumer({
      groupId,
      allowAutoTopicCreation: false,
      ...overrides,
    });
  }

  async onModuleInit(): Promise<void> {
    if (!this.enabled) {
      this.logger.warn('Kafka is disabled (KAFKA_ENABLED=false or KAFKA_BROKERS is empty)');
      return;
    }

    try {
      await this.producer.connect();
      this.producerConnected = true;
      this.logger.log(
        JSON.stringify({
          event: 'kafka.producer.connected',
          brokers: this.configService.get<string[]>('kafka.brokers'),
        }),
      );
    } catch (error) {
      this.logger.error(
        JSON.stringify({
          event: 'kafka.producer.connect_failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.producerConnected) {
      return;
    }
    try {
      await this.producer.disconnect();
    } catch (error) {
      this.logger.warn(
        `Kafka producer disconnect failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    this.producerConnected = false;
  }

  private async ensureProducer(): Promise<void> {
    if (!this.enabled) {
      throw new Error('Kafka is disabled');
    }
    if (!this.producerConnected) {
      await this.producer.connect();
      this.producerConnected = true;
    }
  }

  async publish(
    topic: string,
    key: string | null,
    value: unknown,
    headers: KafkaMessageHeaders = {},
  ): Promise<void> {
    await this.ensureProducer();
    await this.producer.send({
      topic,
      acks: -1,
      compression: CompressionTypes.GZIP,
      messages: [
        {
          key,
          value: typeof value === 'string' ? value : JSON.stringify(value),
          headers: {
            'content-type': 'application/json',
            ...headers,
          },
        },
      ],
    });
  }

  /**
   * Publishes several records to one topic in a single compressed batch.
   * Keeps multiple outbox rows / retries in one producer request.
   */
  async publishBatch(
    topic: string,
    records: Array<{
      key: string | null;
      value: unknown;
      headers?: KafkaMessageHeaders;
    }>,
  ): Promise<void> {
    if (records.length === 0) {
      return;
    }
    await this.ensureProducer();
    await this.producer.send({
      topic,
      acks: -1,
      compression: CompressionTypes.GZIP,
      messages: records.map((record) => ({
        key: record.key,
        value:
          typeof record.value === 'string'
            ? record.value
            : JSON.stringify(record.value),
        headers: {
          'content-type': 'application/json',
          ...record.headers,
        },
      })),
    });
  }

  async ping(): Promise<boolean> {
    if (!this.enabled) {
      return false;
    }
    try {
      await this.ensureProducer();
      return true;
    } catch {
      return false;
    }
  }
}

@Global()
@Module({
  providers: [KafkaService],
  exports: [KafkaService],
})
export class KafkaModule {}
