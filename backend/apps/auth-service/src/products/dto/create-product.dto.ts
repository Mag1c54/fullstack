import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { trimString } from '@app/common/common/utils/transformers.js';
import { ProductCategory } from '../product-category.enum.js';

export class CreateProductDto {
  @ApiProperty({ example: 'ELEC-001', minLength: 3, maxLength: 50 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @Length(3, 50)
  @Matches(/^[A-Z0-9-]+$/, { message: 'sku may contain only uppercase letters, digits and dashes' })
  sku: string;

  @ApiProperty({ example: 'Wireless Headphones', minLength: 2, maxLength: 150 })
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name: string;

  @ApiPropertyOptional({
    example: 'Noise-cancelling over-ear headphones',
    minLength: 5,
    maxLength: 2000,
  })
  @Transform(trimString)
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  @IsOptional()
  description?: string;

  @ApiProperty({ example: 199.99, minimum: 0.01 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1_000_000)
  price: number;

  @ApiProperty({ example: 25, minimum: 0 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  stock: number;

  @ApiProperty({ enum: ProductCategory, example: ProductCategory.ELECTRONICS })
  @IsEnum(ProductCategory)
  category: ProductCategory;

  @ApiPropertyOptional({ example: 4.5, minimum: 0, maximum: 5 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(5)
  @IsOptional()
  rating?: number;

  @ApiPropertyOptional({ example: true })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
