import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { trimString } from '@app/common/common/utils/transformers.js';
import { MAX_CHAT_MESSAGE_LENGTH } from '../chat.constants.js';

export class CreateMessageDto {
  @ApiProperty({
    example: 'Hello team!',
    minLength: 1,
    maxLength: MAX_CHAT_MESSAGE_LENGTH,
  })
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_CHAT_MESSAGE_LENGTH)
  content: string;
}
