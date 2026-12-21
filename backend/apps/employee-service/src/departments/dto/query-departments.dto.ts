import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { SortingQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import { toOptionalBoolean } from '@app/common/common/utils/transformers.js';

export class QueryDepartmentsDto extends SortingQueryDto {
  @ApiPropertyOptional({ example: 'eng' })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ example: true })
  @Transform(toOptionalBoolean)
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional({ enum: ['name', 'createdAt'], default: 'createdAt' })
  @IsIn(['name', 'createdAt'])
  @IsOptional()
  sortBy: 'name' | 'createdAt' = 'createdAt';
}
