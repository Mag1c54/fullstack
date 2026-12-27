import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateNotificationDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  userId: number;

  @ApiProperty({ example: 'order.paid' })
  @IsString()
  @MaxLength(120)
  type: string;

  @ApiProperty({ example: 'Заказ оплачен' })
  @IsString()
  @MaxLength(240)
  title: string;

  @ApiProperty({ example: 'Заказ ORD-2026... успешно оплачен' })
  @IsString()
  body: string;

  @ApiPropertyOptional()
  @IsObject()
  @IsOptional()
  data?: Record<string, unknown>;

  @ApiPropertyOptional({ description: 'Unique deduplication key' })
  @IsString()
  @IsOptional()
  @MaxLength(240)
  dedupeKey?: string;
}
