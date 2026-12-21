import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { SortingQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import { toOptionalBoolean } from '@app/common/common/utils/transformers.js';
import { ProductCategory } from '../product-category.enum.js';

export class QueryProductsDto extends SortingQueryDto {
  @ApiPropertyOptional({ example: 'headphones' })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ enum: ProductCategory })
  @IsEnum(ProductCategory)
  @IsOptional()
  category?: ProductCategory;

  @ApiPropertyOptional({ example: 10 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @IsOptional()
  minPrice?: number;

  @ApiPropertyOptional({ example: 500 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000)
  @IsOptional()
  maxPrice?: number;

  @ApiPropertyOptional({ example: true, description: 'Only products with stock > 0' })
  @Transform(toOptionalBoolean)
  @IsBoolean()
  @IsOptional()
  inStock?: boolean;

  @ApiPropertyOptional({
    enum: ['name', 'price', 'rating', 'stock', 'createdAt'],
    default: 'createdAt',
  })
  @IsIn(['name', 'price', 'rating', 'stock', 'createdAt'])
  @IsOptional()
  sortBy: 'name' | 'price' | 'rating' | 'stock' | 'createdAt' = 'createdAt';
}
