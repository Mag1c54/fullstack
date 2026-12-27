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
import { Department } from '../departments/department.entity.js';
import { Employee } from './employee.entity.js';

function parseLimit(raw: string | undefined): number {
  const parsed = Number(raw ?? 1000);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return 1000;
  }
  return Math.min(Math.floor(parsed), 10_000);
}

@ApiTags('Internal Reports')
@Controller({ path: 'internal/reports', version: VERSION_NEUTRAL })
export class EmployeeInternalReportsController {
  constructor(
    @InjectRepository(Employee)
    private readonly employeesRepository: Repository<Employee>,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Get('employees')
  @ApiOperation({
    summary: 'Employees rows for report generation (service-to-service)',
  })
  async employees(
    @Headers('x-internal-token') token: string | undefined,
    @Query('status') status?: string,
    @Query('departmentId') departmentIdRaw?: string,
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
    const builder = this.employeesRepository
      .createQueryBuilder('e')
      .leftJoin(Department, 'd', 'd.id = e.department_id')
      .select('e.id', 'id')
      .addSelect('e.name', 'name')
      .addSelect('e.email', 'email')
      .addSelect('e.position', 'position')
      .addSelect('e.salary', 'salary')
      .addSelect('e.status', 'status')
      .addSelect('d.name', 'departmentName')
      .addSelect('e.createdAt', 'createdAt')
      .orderBy('e.id', 'ASC')
      .take(limit);
    if (Number.isInteger(cursor) && cursor > 0) {
      builder.andWhere('e.id > :cursor', { cursor });
    }
    if (status) {
      builder.andWhere('e.status = :status', { status });
    }
    if (departmentIdRaw) {
      const departmentId = Number(departmentIdRaw);
      if (!Number.isInteger(departmentId) || departmentId < 1) {
        throw new BadRequestException(
          'departmentId must be a positive integer',
        );
      }
      builder.andWhere('e.department_id = :departmentId', { departmentId });
    }
    const rows = await builder.getRawMany<Record<string, unknown>>();
    const items = rows.map((row) => ({
      ...row,
      id: Number(row.id),
      salary: row.salary === null ? null : Number(row.salary),
    }));
    const nextCursor =
      items.length === limit ? String(items[items.length - 1]?.id ?? '') : null;
    return { data: items, nextCursor: nextCursor || null };
  }
}
