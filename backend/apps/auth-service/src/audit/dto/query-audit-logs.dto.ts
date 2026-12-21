import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { SortingQueryDto } from '@app/common/common/dto/pagination-query.dto.js';

export class QueryAuditLogsDto extends SortingQueryDto {
  @ApiPropertyOptional({ example: 'order.created' })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  action?: string;

  @ApiPropertyOptional({ example: 'order' })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  entityType?: string;

  @ApiPropertyOptional({ example: 3 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  actorId?: number;

  @ApiPropertyOptional({ example: 'order' })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ example: '2026-01-01T00:00:00.000Z' })
  @IsDateString()
  @IsOptional()
  dateFrom?: string;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59.999Z' })
  @IsDateString()
  @IsOptional()
  dateTo?: string;

  @ApiPropertyOptional({
    enum: ['createdAt', 'action', 'entityType'],
    default: 'createdAt',
  })
  @IsIn(['createdAt', 'action', 'entityType'])
  @IsOptional()
  sortBy: 'createdAt' | 'action' | 'entityType' = 'createdAt';
}
