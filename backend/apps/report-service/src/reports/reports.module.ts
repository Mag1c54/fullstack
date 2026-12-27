import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ReportJob } from './report-job.entity.js';
import { ReportSchedule } from './report-schedule.entity.js';
import { ReportScheduler } from './report.scheduler.js';
import { ReportDataClient } from './report-data.client.js';
import { ReportStorageService } from './report-storage.service.js';
import { ReportQueueModule } from './queue.module.js';
import { ReportsController } from './reports.controller.js';
import { ReportsProcessor } from './reports.processor.js';
import { ReportsService } from './reports.service.js';

@Module({
  imports: [
    ReportQueueModule,
    TypeOrmModule.forFeature([ReportJob, ReportSchedule]),
  ],
  controllers: [ReportsController],
  providers: [
    ReportsService,
    ReportsProcessor,
    ReportScheduler,
    ReportDataClient,
    ReportStorageService,
  ],
  exports: [ReportsService, ReportStorageService],
})
export class ReportsModule {}
