import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { ReportsService } from './reports.service.js';

@Injectable()
export class ReportScheduler {
  private readonly logger = new Logger('ReportScheduler');

  constructor(private readonly reportsService: ReportsService) {}

  @Interval('report-due-schedules', 60_000)
  async processDueSchedules(): Promise<void> {
    try {
      const created = await this.reportsService.runDueSchedules();
      if (created > 0) {
        this.logger.log(
          JSON.stringify({ event: 'report.schedules.queued', created }),
        );
      }
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: 'report.schedules.sweep_failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  @Interval('report-retention-cleanup', 3_600_000)
  async cleanupExpiredReports(): Promise<void> {
    try {
      const removed = await this.reportsService.cleanupExpiredReports();
      if (removed > 0) {
        this.logger.log(
          JSON.stringify({ event: 'report.retention.cleaned', removed }),
        );
      }
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: 'report.retention.failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }
}
