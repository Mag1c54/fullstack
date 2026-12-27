import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { WEBHOOKS_QUEUE } from '@app/common/redis/redis.constants.js';
import type { WebhookJobData } from './webhooks.types.js';
import { WebhooksService } from './webhooks.service.js';

@Processor(WEBHOOKS_QUEUE)
export class WebhooksProcessor extends WorkerHost {
  private readonly logger = new Logger('WebhooksWorker');

  constructor(private readonly webhooksService: WebhooksService) {
    super();
  }

  async process(job: Job<WebhookJobData>): Promise<void> {
    try {
      if (job.data.kind === 'incoming') {
        await this.webhooksService.processIncoming(job.data.incomingId);
        return;
      }
      await this.webhooksService.executeDelivery(
        job.data.deliveryId,
        job.data.generation,
      );
    } catch (error) {
      this.logger.error(
        JSON.stringify({
          event: 'webhooks.job_failed',
          jobId: job.id,
          kind: job.data.kind,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      throw error;
    }
  }
}
