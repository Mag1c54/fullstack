import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { SMS_QUEUE } from '@app/common/redis/redis.constants.js';
import { SmsService } from './sms.service.js';
import type { SmsJobData } from './sms.types.js';

@Processor(SMS_QUEUE, { limiter: { max: 5, duration: 1000 } })
export class SmsProcessor extends WorkerHost {
  private readonly logger = new Logger('SmsWorker');

  constructor(private readonly smsService: SmsService) {
    super();
  }

  async process(job: Job<SmsJobData>): Promise<void> {
    try {
      await this.smsService.sendQueueJob(job.data, {
        attempt: job.attemptsMade + 1,
        maxAttempts: job.opts.attempts ?? 1,
      });
    } catch (error) {
      this.logger.error(
        JSON.stringify({
          event: 'sms.job_failed',
          jobId: job.id,
          attempt: job.attemptsMade + 1,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      throw error;
    }
  }
}
