import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '@app/common/common/dto/pagination-query.dto.js';

export class CreateEmailCampaignDto {
  @ApiProperty({ example: 'Ноябрьская рассылка' })
  @IsString()
  @MaxLength(180)
  name: string;

  @ApiProperty({ example: 'otp_code' })
  @IsString()
  @MaxLength(100)
  templateCode: string;

  @ApiPropertyOptional({
    example: { roles: ['user'], emails: ['a@example.com'] },
  })
  @IsObject()
  @IsOptional()
  audienceFilter?: {
    roles?: string[];
    emails?: string[];
    activeOnly?: boolean;
  };

  @ApiPropertyOptional()
  @IsISO8601()
  @IsOptional()
  scheduledAt?: string;
}

export class QueryEmailDeliveriesDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'sent' })
  @IsIn([
    'queued',
    'sent',
    'delivered',
    'bounced',
    'complained',
    'failed',
    'cancelled',
  ])
  @IsOptional()
  status?: string;
}

export class TestEmailDto {
  @ApiProperty({ example: 'test@example.com' })
  @IsEmail()
  email: string;
}

export class SendTransactionalEmailDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  to: string;

  @ApiPropertyOptional({ example: 'otp_code' })
  @IsString()
  @IsOptional()
  templateCode?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  subject?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  html?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  text?: string;

  @ApiPropertyOptional({ type: Object })
  @IsObject()
  @IsOptional()
  variables?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  userId?: number;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(240)
  @IsOptional()
  dedupeKey?: string;
}

export class UnsubscribeDto {
  @ApiPropertyOptional({
    description: 'Signed unsubscribe token (may also be passed in query)',
  })
  @IsString()
  @IsOptional()
  token?: string;
}

export class EmailWebhookDto {
  @ApiProperty({ example: 'evt-1' })
  @IsString()
  @MaxLength(255)
  eventId: string;

  @ApiProperty({
    example: 'bounced',
    enum: ['delivered', 'bounced', 'hard_bounce', 'complained', 'failed'],
  })
  @IsIn(['delivered', 'bounced', 'hard_bounce', 'complained', 'failed'])
  type: string;

  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  email: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  providerMessageId?: string;
}

export class QueryCampaignDeliveriesDto {
  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  status?: string;
}

export class AddEmailSuppressionDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  email: string;

  @ApiPropertyOptional({
    enum: ['unsubscribed', 'hard_bounce', 'complaint'],
    default: 'unsubscribed',
  })
  @IsString()
  @IsOptional()
  reason?: 'unsubscribed' | 'hard_bounce' | 'complaint';

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  source?: string;
}
