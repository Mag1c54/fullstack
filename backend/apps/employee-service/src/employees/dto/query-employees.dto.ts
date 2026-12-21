import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { SortingQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import { EmployeeStatus } from '../employee-status.enum.js';

export class QueryEmployeesDto extends SortingQueryDto {
  @ApiPropertyOptional({ example: 'Alex', description: 'Search by name or email' })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ example: 'IT', description: 'Department name filter' })
  @IsString()
  @MaxLength(120)
  @IsOptional()
  department?: string;

  @ApiPropertyOptional({ example: 1, description: 'Department ID filter' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  departmentId?: number;

  @ApiPropertyOptional({ enum: EmployeeStatus, example: EmployeeStatus.ACTIVE })
  @IsEnum(EmployeeStatus)
  @IsOptional()
  status?: EmployeeStatus;

  @ApiPropertyOptional({
    enum: ['name', 'email', 'salary', 'status', 'createdAt'],
    default: 'createdAt',
  })
  @IsIn(['name', 'email', 'salary', 'status', 'createdAt'])
  @IsOptional()
  sortBy: 'name' | 'email' | 'salary' | 'status' | 'createdAt' = 'createdAt';
}
