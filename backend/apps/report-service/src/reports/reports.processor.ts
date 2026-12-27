import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { REPORTS_QUEUE } from '@app/common/redis/redis.constants.js';
import { ReportsService, type ReportQueueJobData } from './reports.service.js';

@Processor(REPORTS_QUEUE, { concurrency: 2 })
export class ReportsProcessor extends WorkerHost {
  private readonly logger = new Logger('ReportsWorker');

  constructor(private readonly reportsService: ReportsService) {
    super();
  }

  async process(job: Job<ReportQueueJobData>): Promise<void> {
    try {
      await this.reportsService.processJob(job.data.jobId);
    } catch (error) {
      this.logger.error(
        JSON.stringify({
          event: 'report.job_failed',
          queueJobId: job.id,
          jobId: job.data.jobId,
          attempt: job.attemptsMade + 1,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      throw error;
    }
  }
}
