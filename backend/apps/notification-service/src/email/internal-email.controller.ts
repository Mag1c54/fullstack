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
import { SendTransactionalEmailDto } from './dto/email-campaign.dto.js';
import { EmailService } from './email.service.js';

@ApiTags('Internal Email')
@Controller({ path: 'internal/email', version: VERSION_NEUTRAL })
export class InternalEmailController {
  constructor(
    private readonly emailService: EmailService,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Post('send')
  @ApiOperation({ summary: 'Queue transactional email (service-to-service)' })
  async send(
    @Headers('x-internal-token') token: string | undefined,
    @Body() dto: SendTransactionalEmailDto,
  ) {
    const expected = this.configService.getOrThrow<string>(
      'security.internalApiKey',
    );
    if (!expected || !timingSafeStringEqual(token, expected)) {
      throw new UnauthorizedException('Invalid internal token');
    }
    return { data: await this.emailService.sendTransactional(dto) };
  }
}
