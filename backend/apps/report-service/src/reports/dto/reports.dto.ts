import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import {
  REPORT_FORMATS,
  REPORT_JOB_STATUSES,
  REPORT_TYPES,
} from '../report.constants.js';

export class ReportParamsDto {
  @ApiPropertyOptional({ example: '2026-01-01' })
  @IsDateString()
  @IsOptional()
  dateFrom?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsDateString()
  @IsOptional()
  dateTo?: string;

  @ApiPropertyOptional({ example: 'paid' })
  @IsString()
  @MaxLength(64)
  @IsOptional()
  status?: string;

  @ApiPropertyOptional({ example: 'electronics' })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  category?: string;

  @ApiPropertyOptional({ example: 'order.created' })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  action?: string;

  @ApiPropertyOptional({ example: 'admin' })
  @IsString()
  @MaxLength(32)
  @IsOptional()
  role?: string;

  @ApiPropertyOptional({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  userId?: number;

  @ApiPropertyOptional({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  departmentId?: number;

  @ApiPropertyOptional({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  assignedEmployeeId?: number;
}

export class CreateReportJobDto {
  @ApiProperty({ enum: REPORT_TYPES, example: 'orders' })
  @IsIn(REPORT_TYPES)
  type: (typeof REPORT_TYPES)[number];

  @ApiProperty({ enum: REPORT_FORMATS, example: 'xlsx' })
  @IsIn(REPORT_FORMATS)
  format: (typeof REPORT_FORMATS)[number];

  @ApiPropertyOptional({ type: ReportParamsDto })
  @IsObject()
  @ValidateNested()
  @Type(() => ReportParamsDto)
  @IsOptional()
  params?: ReportParamsDto;
}

export class QueryReportJobsDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: REPORT_JOB_STATUSES })
  @IsIn(REPORT_JOB_STATUSES)
  @IsOptional()
  status?: string;

  @ApiPropertyOptional({ enum: REPORT_TYPES })
  @IsIn(REPORT_TYPES)
  @IsOptional()
  type?: string;
}

export class CreateReportScheduleDto {
  @ApiProperty({ enum: REPORT_TYPES, example: 'orders' })
  @IsIn(REPORT_TYPES)
  type: (typeof REPORT_TYPES)[number];

  @ApiProperty({ enum: REPORT_FORMATS, example: 'xlsx' })
  @IsIn(REPORT_FORMATS)
  format: (typeof REPORT_FORMATS)[number];

  @ApiProperty({
    example: '0 9 * * 1',
    description: 'Standard 5/6-field cron in UTC',
  })
  @IsString()
  @MaxLength(120)
  cron: string;

  @ApiPropertyOptional({ type: ReportParamsDto })
  @IsObject()
  @ValidateNested()
  @Type(() => ReportParamsDto)
  @IsOptional()
  params?: ReportParamsDto;

  @ApiPropertyOptional({
    type: [String],
    example: ['admin@example.com'],
  })
  @IsArray()
  @ArrayMaxSize(20)
  @IsEmail({}, { each: true })
  @IsOptional()
  recipients?: string[];

  @ApiPropertyOptional({ default: true })
  @IsBoolean()
  @IsOptional()
  enabled?: boolean;
}

export class UpdateReportScheduleDto {
  @ApiPropertyOptional({ enum: REPORT_TYPES })
  @IsIn(REPORT_TYPES)
  @IsOptional()
  type?: (typeof REPORT_TYPES)[number];

  @ApiPropertyOptional({ enum: REPORT_FORMATS })
  @IsIn(REPORT_FORMATS)
  @IsOptional()
  format?: (typeof REPORT_FORMATS)[number];

  @ApiPropertyOptional({ example: '0 9 * * 1' })
  @IsString()
  @MaxLength(120)
  @IsOptional()
  cron?: string;

  @ApiPropertyOptional({ type: ReportParamsDto })
  @IsObject()
  @ValidateNested()
  @Type(() => ReportParamsDto)
  @IsOptional()
  params?: ReportParamsDto;

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @ArrayMaxSize(20)
  @IsEmail({}, { each: true })
  @IsOptional()
  recipients?: string[];

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  enabled?: boolean;
}
