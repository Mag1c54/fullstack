import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  Query,
  UnauthorizedException,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Repository } from 'typeorm';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import { timingSafeStringEqual } from '@app/common/common/security/constant-time.js';
import { Task } from './task.entity.js';

function parseLimit(raw: string | undefined): number {
  const parsed = Number(raw ?? 1000);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return 1000;
  }
  return Math.min(Math.floor(parsed), 10_000);
}

function parseDate(raw: string | undefined, field: string): string | null {
  if (!raw) {
    return null;
  }
  if (Number.isNaN(Date.parse(raw))) {
    throw new BadRequestException(`${field} must be a valid ISO date`);
  }
  return raw;
}

@ApiTags('Internal Reports')
@Controller({ path: 'internal/reports', version: VERSION_NEUTRAL })
export class TaskInternalReportsController {
  constructor(
    @InjectRepository(Task)
    private readonly tasksRepository: Repository<Task>,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Get('tasks')
  @ApiOperation({
    summary: 'Tasks rows for report generation (service-to-service)',
  })
  async tasks(
    @Headers('x-internal-token') token: string | undefined,
    @Query('status') status?: string,
    @Query('assignedEmployeeId') assignedEmployeeIdRaw?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('cursor') cursorRaw?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const expected = this.configService.getOrThrow<string>(
      'security.internalApiKey',
    );
    if (!expected || !timingSafeStringEqual(token, expected)) {
      throw new UnauthorizedException('Invalid internal token');
    }
    const limit = parseLimit(limitRaw);
    const cursor = Number(cursorRaw);
    const builder = this.tasksRepository
      .createQueryBuilder('t')
      .select('t.id', 'id')
      .addSelect('t.title', 'title')
      .addSelect('t.status', 'status')
      .addSelect('t.assigned_employee_id', 'assignedEmployeeId')
      .addSelect('t.createdAt', 'createdAt')
      .addSelect('t.updatedAt', 'updatedAt')
      .orderBy('t.id', 'ASC')
      .take(limit);
    if (Number.isInteger(cursor) && cursor > 0) {
      builder.andWhere('t.id > :cursor', { cursor });
    }
    if (status) {
      builder.andWhere('t.status = :status', { status });
    }
    if (assignedEmployeeIdRaw) {
      const assignedEmployeeId = Number(assignedEmployeeIdRaw);
      if (!Number.isInteger(assignedEmployeeId) || assignedEmployeeId < 1) {
        throw new BadRequestException(
          'assignedEmployeeId must be a positive integer',
        );
      }
      builder.andWhere('t.assigned_employee_id = :assignedEmployeeId', {
        assignedEmployeeId,
      });
    }
    const from = parseDate(dateFrom, 'dateFrom');
    if (from) builder.andWhere('t.createdAt >= :from', { from });
    const to = parseDate(dateTo, 'dateTo');
    if (to) builder.andWhere('t.createdAt <= :to', { to });
    const rows = await builder.getRawMany<Record<string, unknown>>();
    const items = rows.map((row) => ({
      ...row,
      id: Number(row.id),
      assignedEmployeeId:
        row.assignedEmployeeId === null ? null : Number(row.assignedEmployeeId),
    }));
    const nextCursor =
      items.length === limit ? String(items[items.length - 1]?.id ?? '') : null;
    return { data: items, nextCursor: nextCursor || null };
  }
}
