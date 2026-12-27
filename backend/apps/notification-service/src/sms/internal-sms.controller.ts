import {
  Body,
  Controller,
  Headers,
  Post,
  UnauthorizedException,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import { timingSafeStringEqual } from '@app/common/common/security/constant-time.js';
import { SendInternalSmsDto } from './dto/sms.dto.js';
import { SmsService } from './sms.service.js';

@ApiTags('Internal SMS')
@Controller({ path: 'internal/sms', version: VERSION_NEUTRAL })
export class InternalSmsController {
  constructor(
    private readonly smsService: SmsService,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Post('send')
  @ApiOperation({ summary: 'Queue transactional SMS (service-to-service)' })
  async send(
    @Headers('x-internal-token') token: string | undefined,
    @Body() dto: SendInternalSmsDto,
  ) {
    const expected = this.configService.getOrThrow<string>(
      'security.internalApiKey',
    );
    if (!expected || !timingSafeStringEqual(token, expected)) {
      throw new UnauthorizedException('Invalid internal token');
    }
    return {
      data: await this.smsService.sendSms({
        phone: dto.phone,
        text: dto.text,
        userId: dto.userId,
        dedupeKey: dto.dedupeKey,
      }),
    };
  }
}
