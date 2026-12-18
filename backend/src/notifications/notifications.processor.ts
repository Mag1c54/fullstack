import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { NOTIFICATIONS_QUEUE } from '../redis/redis.constants.js';

export type NotificationJob =
  | { type: 'employee.created'; employeeId: number; email: string }
  | { type: 'employee.updated'; employeeId: number }
  | {
      type: 'task.created';
      taskId: number;
      employeeId: number | null;
      title: string;
    };

@Processor(NOTIFICATIONS_QUEUE)
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger('NotificationsWorker');

  async process(job: Job<NotificationJob>): Promise<void> {
    this.logger.log(
      JSON.stringify({
        event: 'job.processed.start',
        jobId: job.id,
        name: job.name,
        type: job.data.type,
      }),
    );

    // Simulated notification delivery (email/push/etc). Real provider integration can be added later.
    switch (job.data.type) {
      case 'employee.created':
        this.logger.log(
          JSON.stringify({
            event: 'notification.delivered',
            notificationType: 'employee.created',
            employeeId: job.data.employeeId,
            email: job.data.email,
          }),
        );
        break;
      case 'employee.updated':
        this.logger.log(
          JSON.stringify({
            event: 'notification.delivered',
            notificationType: 'employee.updated',
            employeeId: job.data.employeeId,
          }),
        );
        break;
      case 'task.created':
        this.logger.log(
          JSON.stringify({
            event: 'notification.delivered',
            notificationType: 'task.created',
            taskId: job.data.taskId,
            title: job.data.title,
          }),
        );
        break;
      default:
        this.logger.warn(
          JSON.stringify({
            event: 'notification.unknown_type',
            type: (job.data as { type?: string }).type ?? 'n/a',
          }),
        );
    }

    this.logger.log(
      JSON.stringify({ event: 'job.processed', jobId: job.id, name: job.name }),
    );
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job, error: Error): void {
    this.logger.error(
      JSON.stringify({
        event: 'job.failed',
        jobId: job.id,
        name: job.name,
        error: error.message,
      }),
    );
  }
}
