import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';
import { trimString } from '@app/common/common/utils/transformers.js';
import { TaskStatus } from '../task-status.enum.js';

export class CreateTaskDto {
  @ApiProperty({ example: 'Prepare quarterly report', minLength: 2, maxLength: 200 })
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ example: 'Collect metrics and prepare slides' })
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(5000)
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ enum: TaskStatus, default: TaskStatus.TODO })
  @IsEnum(TaskStatus)
  @IsOptional()
  status?: TaskStatus;

  @ApiPropertyOptional({ example: 1, description: 'Assigned employee id' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  assignedEmployeeId?: number;
}
