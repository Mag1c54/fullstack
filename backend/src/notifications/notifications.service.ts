import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { NOTIFICATIONS_QUEUE } from '../redis/redis.constants.js';
import type { NotificationJob } from './notifications.processor.js';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');

  constructor(@InjectQueue(NOTIFICATIONS_QUEUE) private readonly queue: Queue<NotificationJob>) {}

  async enqueue(job: NotificationJob): Promise<void> {
    try {
      await this.queue.add(job.type, job, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: 100,
        removeOnFail: 100,
      });
      this.logger.log(JSON.stringify({ event: 'job.added', type: job.type }));
      this.logger.log(`Job added: ${job.type}`);
    } catch (error) {
      // Background notification failure must not break the main request.
      this.logger.error(
        JSON.stringify({
          event: 'job.add_failed',
          type: job.type,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  /** Handles Redis Pub/Sub events received by TaskEventsModule. */
  handleTaskEvent(event: {
    event?: string;
    taskId?: number;
    assignedEmployeeId?: number | null;
    title?: string;
  }): void {
    if (event.event === 'task.created') {
      this.logger.log(
        `New task created for employee #${event.assignedEmployeeId ?? 'unassigned'} (task #${event.taskId ?? 'unknown'}: ${event.title ?? ''})`,
      );
      return;
    }

    this.logger.log(`Notification event received: ${JSON.stringify(event)}`);
  }
}
