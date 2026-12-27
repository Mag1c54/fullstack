import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { EMAIL_QUEUE } from '@app/common/redis/redis.constants.js';
import { EmailService } from './email.service.js';
import type { EmailJobData } from './email.types.js';

@Processor(EMAIL_QUEUE)
export class EmailProcessor extends WorkerHost {
  private readonly logger = new Logger('EmailWorker');

  constructor(private readonly emailService: EmailService) {
    super();
  }

  async process(job: Job<EmailJobData>): Promise<void> {
    try {
      await this.emailService.sendDelivery(job.data, {
        attempt: job.attemptsMade + 1,
        maxAttempts: job.opts.attempts ?? 1,
      });
    } catch (error) {
      this.logger.error(
        JSON.stringify({
          event: 'email.job_failed',
          jobId: job.id,
          attempt: job.attemptsMade + 1,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      throw error;
    }
  }
}
