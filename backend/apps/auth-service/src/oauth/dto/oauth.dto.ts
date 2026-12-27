import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class ExchangeOAuthCodeDto {
  @ApiProperty()
  @IsString()
  @MinLength(8)
  code: string;
}
