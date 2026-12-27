import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateEmailTemplateDto {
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
  @MaxLength(255)
  subject: string;

  @ApiPropertyOptional({ description: 'MJML source compiled to HTML' })
  @IsString()
  @IsOptional()
  mjml?: string;

  @ApiPropertyOptional({
    description: 'HTML template with Handlebars placeholders',
  })
  @IsString()
  @MinLength(1)
  @IsOptional()
  html?: string;

  @ApiPropertyOptional({ default: true })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
