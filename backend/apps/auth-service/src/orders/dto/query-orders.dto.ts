import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { SortingQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import { OrderStatus } from '../order-status.enum.js';

export class QueryOrdersDto extends SortingQueryDto {
  @ApiPropertyOptional({ enum: OrderStatus })
  @IsEnum(OrderStatus)
  @IsOptional()
  status?: OrderStatus;

  @ApiPropertyOptional({ example: 2, description: 'Admin/manager only: filter by customer id' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  userId?: number;

  @ApiPropertyOptional({ example: 'ORD-2026' })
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
    enum: ['createdAt', 'total', 'status', 'orderNumber'],
    default: 'createdAt',
  })
  @IsIn(['createdAt', 'total', 'status', 'orderNumber'])
  @IsOptional()
  sortBy: 'createdAt' | 'total' | 'status' | 'orderNumber' = 'createdAt';
}
