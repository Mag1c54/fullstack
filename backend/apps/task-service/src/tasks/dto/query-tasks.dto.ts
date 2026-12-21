import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { SortingQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import { TaskStatus } from '../task-status.enum.js';

export class QueryTasksDto extends SortingQueryDto {
  @ApiPropertyOptional({ example: 'report' })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ enum: TaskStatus })
  @IsEnum(TaskStatus)
  @IsOptional()
  status?: TaskStatus;

  @ApiPropertyOptional({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  assignedEmployeeId?: number;

  @ApiPropertyOptional({ enum: ['createdAt', 'title', 'status'], default: 'createdAt' })
  @IsIn(['createdAt', 'title', 'status'])
  @IsOptional()
  sortBy: 'createdAt' | 'title' | 'status' = 'createdAt';
}
