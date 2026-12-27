import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateSmsTemplateDto {
  @ApiProperty({ example: 'otp_code' })
  @IsString()
  @MaxLength(100)
  code: string;

  @ApiProperty({ example: 'Код подтверждения' })
  @IsString()
  @MaxLength(160)
  name: string;

  @ApiProperty({ example: 'Ваш код: {{code}}' })
  @IsString()
  @MinLength(1)
  text: string;

  @ApiPropertyOptional({ default: true })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class UpdateSmsTemplateDto {
  @ApiPropertyOptional()
  @IsString()
  @MaxLength(160)
  @IsOptional()
  name?: string;

  @ApiPropertyOptional()
  @IsString()
  @MinLength(1)
  @IsOptional()
  text?: string;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class CreateSmsCampaignDto {
  @ApiProperty({ example: 'Акция' })
  @IsString()
  @MaxLength(180)
  name: string;

  @ApiProperty({ example: 'promo' })
  @IsString()
  @MaxLength(100)
  templateCode: string;

  @ApiPropertyOptional({
    example: { roles: ['user'], phones: ['+79990000000'] },
  })
  @IsObject()
  @IsOptional()
  audienceFilter?: {
    roles?: string[];
    phones?: string[];
    activeOnly?: boolean;
  };

  @ApiPropertyOptional()
  @IsISO8601()
  @IsOptional()
  scheduledAt?: string;
}

export class TestSmsDto {
  @ApiProperty({ example: '+79990000000' })
  @IsString()
  phone: string;
}

export class SendSmsDto {
  @ApiProperty({ example: '+79990000000' })
  @IsString()
  phone: string;

  @ApiPropertyOptional({ example: 'otp_code' })
  @IsString()
  @IsOptional()
  templateCode?: string;

  @ApiPropertyOptional({ example: 'Ваш код: 123456' })
  @IsString()
  @IsOptional()
  text?: string;

  @ApiPropertyOptional({ type: Object })
  @IsObject()
  @IsOptional()
  variables?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsInt()
  @IsOptional()
  userId?: number;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(240)
  @IsOptional()
  dedupeKey?: string;
}

export class SmsWebhookDto {
  @ApiProperty({ example: 'evt-1' })
  @IsString()
  @MaxLength(255)
  eventId: string;

  @ApiProperty({ enum: ['delivered', 'failed', 'stop'] })
  @IsIn(['delivered', 'failed', 'stop'])
  type: string;

  @ApiProperty({ example: '+79990000000' })
  @IsString()
  @MaxLength(32)
  phone: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  @MaxLength(255)
  providerMessageId?: string;
}

export class AddSmsOptOutDto {
  @ApiProperty({ example: '+79990000000' })
  @IsString()
  phone: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  source?: string;
}

export class SendInternalSmsDto {
  @ApiProperty({ example: '+79990000000' })
  @IsString()
  phone: string;

  @ApiProperty({ example: 'Ваш код: 123456' })
  @IsString()
  text: string;

  @ApiPropertyOptional()
  @IsOptional()
  userId?: number;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(240)
  @IsOptional()
  dedupeKey?: string;
}

export class SmsCampaignListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}
