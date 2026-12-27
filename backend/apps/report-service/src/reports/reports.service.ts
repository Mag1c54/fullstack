import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import type { Queue } from 'bullmq';
import { CronExpressionParser } from 'cron-parser';
import { LessThanOrEqual, Repository } from 'typeorm';
import {
  buildPaginationMeta,
  calculateSkip,
} from '@app/common/common/utils/pagination.js';
import type { PaginationQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import { REPORTS_QUEUE } from '@app/common/redis/redis.constants.js';
import { RedisService } from '@app/common/redis/redis.service.js';
import type {
  CreateReportJobDto,
  CreateReportScheduleDto,
  QueryReportJobsDto,
  ReportParamsDto,
  UpdateReportScheduleDto,
} from './dto/reports.dto.js';
import {
  REPORT_EXTENSIONS,
  REPORT_JOB_ID_PREFIX,
  REPORT_MANAGER_TYPES,
  REPORT_MAX_ATTEMPTS,
  REPORT_MAX_ROWS_LIMIT,
  REPORT_MAX_SCHEDULES_PER_USER,
  REPORT_MIME_TYPES,
  REPORT_RATE_LIMIT_MAX,
  REPORT_RATE_LIMIT_PREFIX,
  REPORT_RATE_LIMIT_WINDOW_SECONDS,
  REPORT_SCHEDULE_LOCK_KEY,
  REPORT_SCHEDULE_LOCK_TTL_SECONDS,
  type ReportFormat,
  type ReportType,
} from './report.constants.js';
import { ReportDataClient } from './report-data.client.js';
import { generateReportBuffer } from './report-generators.js';
import { ReportJob } from './report-job.entity.js';
import { ReportSchedule } from './report-schedule.entity.js';
import { ReportStorageService } from './report-storage.service.js';

export interface ReportIdentity {
  userId: number;
  role: string;
}

export interface ReportQueueJobData {
  jobId: string;
}

export type ReportDownloadResult =
  | { kind: 'redirect'; url: string }
  | {
      kind: 'file';
      path: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      stream: NodeJS.ReadableStream;
    };

const PARAM_KEYS = [
  'dateFrom',
  'dateTo',
  'status',
  'category',
  'action',
  'role',
  'userId',
  'departmentId',
  'assignedEmployeeId',
] as const;

function normalizeParams(
  params?: ReportParamsDto | Record<string, unknown>,
): Record<string, unknown> {
  if (!params) {
    return {};
  }
  const source = params as Record<string, unknown>;
  const normalized: Record<string, unknown> = {};
  for (const key of PARAM_KEYS) {
    const value = source[key];
    if (value !== undefined && value !== null && value !== '') {
      normalized[key] = value;
    }
  }
  return normalized;
}

export function computeNextCronDate(cron: string, from = new Date()): Date {
  try {
    const interval = CronExpressionParser.parse(cron, {
      currentDate: from,
      tz: 'UTC',
    });
    return interval.next().toDate();
  } catch {
    throw new BadRequestException('Invalid cron expression');
  }
}

@Injectable()
export class ReportsService {
  private readonly logger = new Logger('Reports');

  constructor(
    @InjectRepository(ReportJob)
    private readonly jobsRepository: Repository<ReportJob>,
    @InjectRepository(ReportSchedule)
    private readonly schedulesRepository: Repository<ReportSchedule>,
    @InjectQueue(REPORTS_QUEUE)
    private readonly queue: Queue<ReportQueueJobData>,
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly storage: ReportStorageService,
    private readonly dataClient: ReportDataClient,
  ) {}

  private isAdmin(identity: ReportIdentity): boolean {
    return identity.role === 'admin';
  }

  private isManager(identity: ReportIdentity): boolean {
    return identity.role === 'manager';
  }

  private assertRoleAllowed(identity: ReportIdentity): void {
    if (!this.isAdmin(identity) && !this.isManager(identity)) {
      throw new ForbiddenException('Reports are not available for this role');
    }
  }

  private assertTypeAllowed(identity: ReportIdentity, type: string): void {
    this.assertRoleAllowed(identity);
    if (this.isAdmin(identity)) {
      return;
    }
    if (!REPORT_MANAGER_TYPES.includes(type as ReportType)) {
      throw new ForbiddenException(
        'You do not have access to this report type',
      );
    }
  }

  private async enforceRateLimit(userId: number): Promise<void> {
    const key = `${REPORT_RATE_LIMIT_PREFIX}${userId}`;
    let count: number;
    try {
      count = await this.redisService.incrementWithTtl(
        key,
        REPORT_RATE_LIMIT_WINDOW_SECONDS,
      );
    } catch (error) {
      // Fail closed: without a working rate limiter we do not accept new jobs.
      this.logger.error(
        JSON.stringify({
          event: 'report.rate_limit.unavailable',
          userId,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      throw new ServiceUnavailableException(
        'Report service is temporarily unavailable',
      );
    }
    if (count > REPORT_RATE_LIMIT_MAX) {
      throw new HttpException(
        'Too many report jobs requested. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async createJob(
    identity: ReportIdentity,
    dto: CreateReportJobDto,
    options: { skipRateLimit?: boolean; recipients?: string[] } = {},
  ): Promise<ReportJob> {
    this.assertTypeAllowed(identity, dto.type);
    if (!options.skipRateLimit) {
      await this.enforceRateLimit(identity.userId);
    }
    const job = await this.jobsRepository.save(
      this.jobsRepository.create({
        userId: identity.userId,
        type: dto.type,
        format: dto.format,
        params: normalizeParams(dto.params),
        recipients: this.normalizeRecipients(options.recipients),
        status: 'queued',
        progress: 0,
        fileKey: null,
        fileName: null,
        mimeType: null,
        sizeBytes: null,
        error: null,
        attempts: 0,
        startedAt: null,
        completedAt: null,
      }),
    );
    try {
      await this.enqueue(job.id);
    } catch (error) {
      job.status = 'failed';
      job.error =
        error instanceof Error
          ? `Failed to enqueue report job: ${error.message}`
          : 'Failed to enqueue report job';
      await this.jobsRepository.save(job);
      throw error;
    }
    return job;
  }

  private async enqueue(jobId: string): Promise<void> {
    await this.queue.add(
      'generate',
      { jobId },
      {
        jobId: `${REPORT_JOB_ID_PREFIX}${jobId}`,
        attempts: REPORT_MAX_ATTEMPTS,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 200,
        removeOnFail: 500,
      },
    );
  }

  async listJobs(
    identity: ReportIdentity,
    query: QueryReportJobsDto,
  ): Promise<{
    items: ReportJob[];
    meta: ReturnType<typeof buildPaginationMeta>;
  }> {
    this.assertRoleAllowed(identity);
    const builder = this.jobsRepository.createQueryBuilder('job');
    if (!this.isAdmin(identity)) {
      builder.andWhere('job.userId = :userId', { userId: identity.userId });
      if (this.isManager(identity)) {
        builder.andWhere('job.type IN (:...allowedTypes)', {
          allowedTypes: [...REPORT_MANAGER_TYPES],
        });
      }
    }
    if (query.status) {
      builder.andWhere('job.status = :status', { status: query.status });
    }
    if (query.type) {
      builder.andWhere('job.type = :type', { type: query.type });
    }
    builder
      .orderBy('job.createdAt', 'DESC')
      .skip(calculateSkip(query.page, query.limit))
      .take(query.limit);
    const [items, total] = await builder.getManyAndCount();
    return {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async getJob(identity: ReportIdentity, id: string): Promise<ReportJob> {
    return this.findOwnedJob(identity, id);
  }

  private async findOwnedJob(
    identity: ReportIdentity,
    id: string,
  ): Promise<ReportJob> {
    this.assertRoleAllowed(identity);
    const job = await this.jobsRepository.findOne({ where: { id } });
    if (!job) {
      throw new NotFoundException(`Report job with id ${id} was not found`);
    }
    if (job.userId !== identity.userId && !this.isAdmin(identity)) {
      throw new ForbiddenException('You do not have access to this report job');
    }
    if (!this.isAdmin(identity)) {
      this.assertTypeAllowed(identity, job.type);
    }
    return job;
  }

  async resolveDownload(
    identity: ReportIdentity,
    id: string,
  ): Promise<ReportDownloadResult> {
    const job = await this.findOwnedJob(identity, id);
    if (job.status !== 'completed') {
      throw new ConflictException(
        `Report job is not ready for download (status: ${job.status})`,
      );
    }
    if (!job.fileKey || !job.fileName || !job.mimeType) {
      throw new ConflictException('Report file is not available');
    }
    const presignedUrl = await this.storage.getPresignedDownloadUrl(
      job.fileKey,
    );
    if (presignedUrl) {
      return { kind: 'redirect', url: presignedUrl };
    }
    const file = await this.storage.getLocalFile(job.fileKey);
    if (!file) {
      throw new GoneException('Report file is no longer available');
    }
    return {
      kind: 'file',
      path: file.path,
      fileName: job.fileName,
      mimeType: job.mimeType,
      sizeBytes: job.sizeBytes ?? file.sizeBytes,
      stream: file.stream,
    };
  }

  async deleteJob(
    identity: ReportIdentity,
    id: string,
  ): Promise<{ success: true }> {
    const job = await this.findOwnedJob(identity, id);
    if (job.status === 'queued' || job.status === 'processing') {
      job.status = 'canceled';
      job.error = null;
      await this.jobsRepository.save(job);
      try {
        const queued = await this.queue.getJob(
          `${REPORT_JOB_ID_PREFIX}${job.id}`,
        );
        if (queued) {
          if (typeof queued.remove === 'function') {
            await queued.remove().catch(() => undefined);
          }
        }
      } catch (error) {
        this.logger.warn(
          JSON.stringify({
            event: 'report.queue.remove_failed',
            jobId: job.id,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      }
    }
    if (job.fileKey) {
      try {
        await this.storage.deleteObject(job.fileKey);
      } catch (error) {
        this.logger.warn(
          JSON.stringify({
            event: 'report.file.delete_failed',
            jobId: job.id,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      }
    }
    await this.jobsRepository.delete({ id: job.id });
    return { success: true };
  }

  private async isJobCanceledOrDeleted(jobId: string): Promise<boolean> {
    const current = await this.jobsRepository.findOne({ where: { id: jobId } });
    return !current || current.status === 'canceled';
  }

  async processJob(jobId: string): Promise<void> {
    const job = await this.jobsRepository.findOne({ where: { id: jobId } });
    if (!job) {
      this.logger.warn(JSON.stringify({ event: 'report.job.missing', jobId }));
      return;
    }
    if (
      job.status === 'completed' ||
      job.status === 'canceled' ||
      job.status === 'failed'
    ) {
      return;
    }
    job.attempts += 1;
    job.status = 'processing';
    job.progress = 5;
    job.error = null;
    job.startedAt = job.startedAt ?? new Date();
    await this.jobsRepository.save(job);

    let uploadedFileKey: string | null = null;
    try {
      const configuredMaxRows =
        this.configService.get<number>('reports.maxRows') ?? 10_000;
      const maxRows = Math.min(
        Math.max(1, Math.floor(configuredMaxRows)),
        REPORT_MAX_ROWS_LIMIT,
      );
      const rows = await this.dataClient.fetchRows(
        job.type as ReportType,
        job.params,
        maxRows,
      );
      if (await this.isJobCanceledOrDeleted(jobId)) {
        return;
      }
      job.progress = 35;
      await this.jobsRepository.save(job);

      const format = job.format as ReportFormat;
      const buffer = await generateReportBuffer({
        type: job.type as ReportType,
        format,
        rows,
      });
      if (await this.isJobCanceledOrDeleted(jobId)) {
        return;
      }
      job.progress = 75;
      await this.jobsRepository.save(job);

      const extension = REPORT_EXTENSIONS[format];
      const mimeType = REPORT_MIME_TYPES[format];
      const fileKey = `reports/${job.userId}/${job.id}.${extension}`;
      const fileName = `${job.type}-report-${job.id.slice(0, 8)}.${extension}`;
      await this.storage.putObject(fileKey, buffer, mimeType);
      uploadedFileKey = fileKey;
      if (await this.isJobCanceledOrDeleted(jobId)) {
        await this.storage.deleteObject(fileKey).catch(() => undefined);
        return;
      }

      job.status = 'completed';
      job.progress = 100;
      job.fileKey = fileKey;
      job.fileName = fileName;
      job.mimeType = mimeType;
      job.sizeBytes = buffer.length;
      job.error = null;
      job.completedAt = new Date();
      await this.jobsRepository.save(job);
      this.logger.log(
        JSON.stringify({
          event: 'report.completed',
          jobId: job.id,
          type: job.type,
          format,
          rows: rows.length,
          sizeBytes: buffer.length,
          attempt: job.attempts,
        }),
      );
      await this.sendReportReadyEmails(job);
    } catch (error) {
      if (uploadedFileKey) {
        await this.storage.deleteObject(uploadedFileKey).catch(() => undefined);
      }
      if (await this.isJobCanceledOrDeleted(jobId)) {
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      job.error = message.slice(0, 2000);
      job.progress = 0;
      if (job.attempts >= REPORT_MAX_ATTEMPTS) {
        job.status = 'failed';
        job.completedAt = new Date();
      } else {
        job.status = 'queued';
      }
      await this.jobsRepository.save(job);
      throw error;
    }
  }

  private async sendReportReadyEmails(job: ReportJob): Promise<void> {
    const recipients = this.normalizeRecipients(job.recipients);
    if (recipients.length === 0) {
      return;
    }
    const baseUrl = this.configService
      .get<string>('services.notificationUrl')
      ?.replace(/\/+$/, '');
    if (!baseUrl) {
      return;
    }
    let token: string;
    try {
      token = this.configService.getOrThrow<string>('security.internalApiKey');
    } catch {
      return;
    }
    const appUrl = (
      this.configService.get<string>('mail.publicAppUrl') ??
      this.configService.get<string>('oauth.frontendUrl') ??
      ''
    ).replace(/\/+$/, '');
    const link = appUrl ? `${appUrl}/reports` : '';
    for (const recipient of recipients) {
      try {
        const response = await fetch(`${baseUrl}/api/internal/email/send`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-internal-token': token,
          },
          body: JSON.stringify({
            to: recipient,
            subject: `Report ready: ${job.type} (${job.format})`,
            text: `Your scheduled ${job.type} report (${job.format}) is ready.${link ? ` Open it at ${link}.` : ''}`,
            html: `<p>Your scheduled <strong>${job.type}</strong> report (${job.format}) is ready.</p>${link ? `<p><a href="${link}">Open reports</a></p>` : ''}`,
            dedupeKey: `report:${job.id}:${recipient}`,
          }),
          signal: AbortSignal.timeout(2000),
        });
        if (!response.ok) {
          this.logger.warn(
            JSON.stringify({
              event: 'report.email_failed',
              jobId: job.id,
              status: response.status,
            }),
          );
        }
      } catch (error) {
        this.logger.warn(
          JSON.stringify({
            event: 'report.email_failed',
            jobId: job.id,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      }
    }
  }

  async cleanupExpiredReports(now = new Date()): Promise<number> {
    const retentionDays =
      this.configService.get<number>('reports.retentionDays') ?? 7;
    const cutoff = new Date(
      now.getTime() - Math.max(1, retentionDays) * 24 * 60 * 60 * 1000,
    );
    const expired = await this.jobsRepository.find({
      where: { status: 'completed', completedAt: LessThanOrEqual(cutoff) },
      take: 200,
    });
    let removed = 0;
    for (const job of expired) {
      if (job.fileKey) {
        await this.storage.deleteObject(job.fileKey).catch((error) => {
          this.logger.warn(
            JSON.stringify({
              event: 'report.retention.delete_failed',
              jobId: job.id,
              error: error instanceof Error ? error.message : String(error),
            }),
          );
        });
      }
      await this.jobsRepository.delete({ id: job.id });
      removed += 1;
    }
    return removed;
  }

  async listSchedules(
    identity: ReportIdentity,
    query: PaginationQueryDto,
  ): Promise<{
    items: ReportSchedule[];
    meta: ReturnType<typeof buildPaginationMeta>;
  }> {
    this.assertRoleAllowed(identity);
    const builder = this.schedulesRepository.createQueryBuilder('schedule');
    if (!this.isAdmin(identity)) {
      builder.andWhere('schedule.userId = :userId', {
        userId: identity.userId,
      });
      if (this.isManager(identity)) {
        builder.andWhere('schedule.type IN (:...allowedTypes)', {
          allowedTypes: [...REPORT_MANAGER_TYPES],
        });
      }
    }
    builder
      .orderBy('schedule.createdAt', 'DESC')
      .skip(calculateSkip(query.page, query.limit))
      .take(query.limit);
    const [items, total] = await builder.getManyAndCount();
    return {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async createSchedule(
    identity: ReportIdentity,
    dto: CreateReportScheduleDto,
  ): Promise<ReportSchedule> {
    this.assertTypeAllowed(identity, dto.type);
    const existingCount = await this.schedulesRepository.count({
      where: { userId: identity.userId },
    });
    if (existingCount >= REPORT_MAX_SCHEDULES_PER_USER) {
      throw new ConflictException(
        `A user can have at most ${REPORT_MAX_SCHEDULES_PER_USER} report schedules`,
      );
    }
    const enabled = dto.enabled ?? true;
    const nextRunAt = enabled ? computeNextCronDate(dto.cron) : null;
    const recipients = this.normalizeRecipients(dto.recipients);
    const schedule = this.schedulesRepository.create({
      userId: identity.userId,
      type: dto.type,
      format: dto.format,
      cron: dto.cron.trim(),
      params: normalizeParams(dto.params),
      recipients,
      enabled,
      nextRunAt,
      lastRunAt: null,
    });
    return this.schedulesRepository.save(schedule);
  }

  async updateSchedule(
    identity: ReportIdentity,
    id: string,
    dto: UpdateReportScheduleDto,
  ): Promise<ReportSchedule> {
    const schedule = await this.findOwnedSchedule(identity, id);
    if (dto.type !== undefined) {
      this.assertTypeAllowed(identity, dto.type);
      schedule.type = dto.type;
    }
    if (dto.format !== undefined) schedule.format = dto.format;
    if (dto.params !== undefined) {
      schedule.params = normalizeParams(dto.params);
    }
    if (dto.recipients !== undefined) {
      schedule.recipients = this.normalizeRecipients(dto.recipients);
    }
    let cronChanged = false;
    if (dto.cron !== undefined) {
      schedule.cron = dto.cron.trim();
      cronChanged = true;
    }
    if (dto.enabled !== undefined) {
      schedule.enabled = dto.enabled;
    }
    if (!schedule.enabled) {
      schedule.nextRunAt = null;
    } else if (cronChanged || !schedule.nextRunAt) {
      schedule.nextRunAt = computeNextCronDate(schedule.cron);
    }
    return this.schedulesRepository.save(schedule);
  }

  async deleteSchedule(
    identity: ReportIdentity,
    id: string,
  ): Promise<{ success: true }> {
    const schedule = await this.findOwnedSchedule(identity, id);
    await this.schedulesRepository.remove(schedule);
    return { success: true };
  }

  private async findOwnedSchedule(
    identity: ReportIdentity,
    id: string,
  ): Promise<ReportSchedule> {
    this.assertRoleAllowed(identity);
    const schedule = await this.schedulesRepository.findOne({
      where: { id },
    });
    if (!schedule) {
      throw new NotFoundException(
        `Report schedule with id ${id} was not found`,
      );
    }
    if (schedule.userId !== identity.userId && !this.isAdmin(identity)) {
      throw new ForbiddenException(
        'You do not have access to this report schedule',
      );
    }
    if (!this.isAdmin(identity)) {
      this.assertTypeAllowed(identity, schedule.type);
    }
    return schedule;
  }

  private normalizeRecipients(recipients?: string[]): string[] {
    if (!recipients) {
      return [];
    }
    return [
      ...new Set(
        recipients
          .map((recipient) => recipient.trim().toLowerCase())
          .filter(Boolean),
      ),
    ];
  }

  async runDueSchedules(): Promise<number> {
    const locked = await this.redisService.setNx(
      REPORT_SCHEDULE_LOCK_KEY,
      '1',
      REPORT_SCHEDULE_LOCK_TTL_SECONDS,
    );
    if (!locked) {
      return 0;
    }
    try {
      const now = new Date();
      const due = await this.schedulesRepository.find({
        where: { enabled: true, nextRunAt: LessThanOrEqual(now) },
        order: { nextRunAt: 'ASC' },
        take: 50,
      });
      let created = 0;
      for (const schedule of due) {
        try {
          await this.createJob(
            { userId: schedule.userId, role: 'admin' },
            {
              type: schedule.type as CreateReportJobDto['type'],
              format: schedule.format as CreateReportJobDto['format'],
              params: schedule.params as ReportParamsDto,
            },
            { skipRateLimit: true, recipients: schedule.recipients },
          );
          created += 1;
          schedule.lastRunAt = now;
          schedule.nextRunAt = computeNextCronDate(schedule.cron, now);
        } catch (error) {
          this.logger.warn(
            JSON.stringify({
              event: 'report.schedule.failed',
              scheduleId: schedule.id,
              error: error instanceof Error ? error.message : String(error),
            }),
          );
          schedule.lastRunAt = now;
          try {
            schedule.nextRunAt = computeNextCronDate(schedule.cron, now);
          } catch {
            schedule.enabled = false;
            schedule.nextRunAt = null;
          }
        }
        await this.schedulesRepository.save(schedule);
      }
      return created;
    } finally {
      await this.redisService.del(REPORT_SCHEDULE_LOCK_KEY).catch(() => 0);
    }
  }
}
