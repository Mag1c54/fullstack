import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { SortingQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import { toOptionalBoolean } from '@app/common/common/utils/transformers.js';
import { UserRole } from '../user-role.enum.js';

export class QueryUsersDto extends SortingQueryDto {
  @ApiPropertyOptional({ example: 'john' })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ enum: UserRole })
  @IsEnum(UserRole)
  @IsOptional()
  role?: UserRole;

  @ApiPropertyOptional({ example: true })
  @Transform(toOptionalBoolean)
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional({ enum: ['name', 'email', 'role', 'createdAt'], default: 'createdAt' })
  @IsIn(['name', 'email', 'role', 'createdAt'])
  @IsOptional()
  sortBy: 'name' | 'email' | 'role' | 'createdAt' = 'createdAt';
}
