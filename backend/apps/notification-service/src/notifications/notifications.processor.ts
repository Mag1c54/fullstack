import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { NOTIFICATIONS_QUEUE } from '@app/common/redis/redis.constants.js';
import { NotificationsService } from './notifications.service.js';
import type { NotificationJobData } from './notifications.types.js';

@Processor(NOTIFICATIONS_QUEUE)
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger('NotificationsWorker');

  constructor(private readonly notificationsService: NotificationsService) {
    super();
  }

  async process(job: Job<NotificationJobData>): Promise<void> {
    const { envelope, attempt } = job.data;
    this.logger.log(
      JSON.stringify({
        event: 'job.processed.start',
        jobId: job.id,
        eventType: envelope.eventType,
        eventId: envelope.eventId,
        attempt,
      }),
    );

    try {
      await this.notificationsService.deliver(envelope);
    } catch (error) {
      await this.notificationsService.handleJobFailure(
        envelope,
        attempt,
        error,
      );
      throw error;
    }

    this.logger.log(
      JSON.stringify({
        event: 'job.processed',
        jobId: job.id,
        eventType: envelope.eventType,
        eventId: envelope.eventId,
      }),
    );
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<NotificationJobData> | undefined, error: Error): void {
    this.logger.error(
      JSON.stringify({
        event: 'job.failed',
        jobId: job?.id,
        eventType: job?.data?.envelope?.eventType,
        eventId: job?.data?.envelope?.eventId,
        attempt: job?.data?.attempt,
        error: error.message,
      }),
    );
  }
}
