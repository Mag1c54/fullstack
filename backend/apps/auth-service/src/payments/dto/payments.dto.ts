import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import { PAYMENT_STATUSES } from '../payment.types.js';

export class CreatePaymentDto {
  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  orderId: number;
}

export class QueryPaymentsDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsIn(PAYMENT_STATUSES)
  @IsOptional()
  status?: string;

  @ApiPropertyOptional()
  @Type(() => Number)
  @IsInt()
  @IsOptional()
  orderId?: number;
}

export class RefundPaymentDto {
  @ApiPropertyOptional({
    description: 'Refund amount in minor units; defaults to remaining amount',
    example: 10000,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  amountMinor?: number;

  @ApiPropertyOptional({ example: 'Customer request' })
  @IsString()
  @MaxLength(500)
  @IsOptional()
  reason?: string;
}

export class PaymentWebhookAmountDto {
  @ApiProperty({ example: '399.98' })
  @IsNumberString()
  value: string;

  @ApiProperty({ example: 'RUB' })
  @IsString()
  @MaxLength(3)
  currency: string;
}

export class PaymentWebhookObjectDto {
  @ApiProperty({ example: '2c9c...' })
  @IsString()
  @MaxLength(255)
  id: string;

  @ApiPropertyOptional({ example: 'succeeded' })
  @IsString()
  @MaxLength(64)
  @IsOptional()
  status?: string;

  @ApiPropertyOptional({
    type: PaymentWebhookAmountDto,
    example: { value: '399.98', currency: 'RUB' },
  })
  @ValidateNested()
  @Type(() => PaymentWebhookAmountDto)
  @IsOptional()
  amount?: PaymentWebhookAmountDto;
}

export class PaymentWebhookDto {
  @ApiProperty({ example: 'payment.succeeded' })
  @IsString()
  @MaxLength(100)
  event: string;

  @ApiProperty({ type: PaymentWebhookObjectDto })
  @ValidateNested()
  @Type(() => PaymentWebhookObjectDto)
  object: PaymentWebhookObjectDto;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(255)
  @IsOptional()
  eventId?: string;
}
