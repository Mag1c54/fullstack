import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, MinLength } from 'class-validator';

export class EnableMfaDto {
  @ApiProperty({ example: '123456' })
  @IsString()
  @Length(6, 20)
  code: string;
}

export class DisableMfaDto {
  @ApiPropertyOptional({
    example: 'StrongPass1',
    description:
      'Required for password accounts; omitted for OAuth-only accounts',
  })
  @IsString()
  @MinLength(1)
  @IsOptional()
  password?: string;

  @ApiProperty({ example: '123456' })
  @IsString()
  @Length(6, 20)
  code: string;
}

export class VerifyMfaDto {
  @ApiProperty()
  @IsString()
  @MinLength(16)
  challengeToken: string;

  @ApiProperty({ example: '123456' })
  @IsString()
  @Length(6, 20)
  code: string;
}
