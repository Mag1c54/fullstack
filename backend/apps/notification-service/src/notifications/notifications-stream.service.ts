import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import {
  Observable,
  Subject,
  filter,
  interval,
  map,
  merge,
  takeUntil,
} from 'rxjs';
import { RedisService } from '@app/common/redis/redis.service.js';

const NOTIFICATIONS_STREAM_CHANNEL = 'notifications:stream';

export interface NotificationStreamPayload {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  createdAt: string;
  unreadCount: number;
}

interface StreamEnvelope {
  userId: number;
  payload: NotificationStreamPayload | { id: string; readAt: string };
  event: 'notification' | 'read';
}

@Injectable()
export class NotificationsStreamService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger('NotificationsStream');
  private readonly subject = new Subject<StreamEnvelope>();
  private readonly destroy$ = new Subject<void>();
  private readonly instanceId = randomUUID();
  private subscriber: Redis | null = null;

  constructor(
    @Optional()
    private readonly redisService?: RedisService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.redisService) {
      return;
    }
    try {
      const subscriber = this.redisService.getClient().duplicate();
      subscriber.on('message', (channel, message) => {
        if (channel !== NOTIFICATIONS_STREAM_CHANNEL) {
          return;
        }
        try {
          const parsed = JSON.parse(message) as StreamEnvelope & {
            origin?: string;
          };
          if (parsed.origin === this.instanceId) {
            return;
          }
          const { origin: _origin, ...envelope } = parsed;
          this.subject.next(envelope as StreamEnvelope);
        } catch {
          // Ignore malformed pub/sub messages.
        }
      });
      subscriber.on('error', (error) => {
        this.logger.warn(
          JSON.stringify({
            event: 'notifications.stream.redis_error',
            error: error.message,
          }),
        );
      });
      await subscriber.subscribe(NOTIFICATIONS_STREAM_CHANNEL);
      this.subscriber = subscriber;
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: 'notifications.stream.subscribe_failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  emitNotification(userId: number, payload: NotificationStreamPayload): void {
    this.emit({ userId, payload, event: 'notification' });
  }

  emitRead(userId: number, id: string, readAt: string): void {
    this.emit({
      userId,
      payload: { id, readAt },
      event: 'read',
    });
  }

  private emit(envelope: StreamEnvelope): void {
    this.subject.next(envelope);
    if (!this.redisService) {
      return;
    }
    void this.redisService
      .publish(NOTIFICATIONS_STREAM_CHANNEL, {
        ...envelope,
        origin: this.instanceId,
      })
      .catch((error: unknown) => {
        this.logger.warn(
          JSON.stringify({
            event: 'notifications.stream.publish_failed',
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      });
  }

  streamFor(userId: number): Observable<{
    type: string;
    data: string | Record<string, unknown>;
    retry?: number;
  }> {
    const events$ = this.subject.pipe(
      filter((entry) => entry.userId === userId),
      map((entry) => ({
        type: entry.event,
        data: entry.payload as unknown as Record<string, unknown>,
      })),
    );
    const heartbeat$ = interval(15_000).pipe(
      map(() => ({
        type: 'heartbeat',
        data: { timestamp: new Date().toISOString() },
      })),
    );
    return merge(events$, heartbeat$).pipe(takeUntil(this.destroy$));
  }

  async onModuleDestroy(): Promise<void> {
    this.destroy$.next();
    this.destroy$.complete();
    this.subject.complete();
    if (this.subscriber) {
      const subscriber = this.subscriber;
      this.subscriber = null;
      try {
        await subscriber.unsubscribe(NOTIFICATIONS_STREAM_CHANNEL);
        await subscriber.quit();
      } catch {
        subscriber.disconnect();
      }
    }
  }
}
