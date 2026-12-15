import { Global, Inject, Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { REDIS_CLIENT, TASK_EVENTS_CHANNEL } from '../redis/redis.constants.js';
import { NotificationsModule } from './notifications.module.js';
import { NotificationsService } from './notifications.service.js';

@Global()
@Module({
  imports: [NotificationsModule],
})
export class TaskEventsModule implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('TaskEvents');
  private subscriber: Redis | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly notificationsService: NotificationsService,
    @Inject(REDIS_CLIENT) private readonly redisClient: Redis,
  ) {}

  async onModuleInit(): Promise<void> {
    // Dedicated connection for SUBSCRIBE (ioredis connection in subscriber mode can't be used for commands).
    this.subscriber = this.redisClient.duplicate();

    this.subscriber.on('message', (channel: string, message: string) => {
      if (channel !== TASK_EVENTS_CHANNEL) return;

      try {
        const payload = JSON.parse(message) as { event?: string; taskId?: number; assignedEmployeeId?: number | null; title?: string };
        this.notificationsService.handleTaskEvent(payload);
      } catch {
        this.logger.log(`Task event received (raw): ${message}`);
      }
    });

    await this.subscriber.subscribe(TASK_EVENTS_CHANNEL);
    this.logger.log(`Subscribed to Redis channel: ${TASK_EVENTS_CHANNEL}`);
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.subscriber) return;
    try {
      await this.subscriber.unsubscribe(TASK_EVENTS_CHANNEL);
      await this.subscriber.quit();
    } catch {
      this.subscriber.disconnect();
    }
  }
}
