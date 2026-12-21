import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';
import { normalizeEmail } from '@app/common/common/utils/transformers.js';

export class ResetPasswordDto {
  @ApiProperty({ example: 'user@example.com' })
  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiProperty({ example: '123456', description: 'Temporary reset code sent to the user' })
  @IsString()
  @Length(4, 12)
  code: string;

  @ApiProperty({ example: 'NewStrongPass1', minLength: 8, maxLength: 72 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, {
    message: 'newPassword must contain at least one uppercase letter, one lowercase letter and one digit',
  })
  newPassword: string;
}
