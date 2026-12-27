import {
  Body,
  Controller,
  Headers,
  Post,
  UnauthorizedException,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import { timingSafeStringEqual } from '@app/common/common/security/constant-time.js';
import { WebhooksService } from './webhooks.service.js';

export class InternalDispatchWebhookDto {
  @ApiPropertyOptional()
  @IsString()
  @MaxLength(255)
  @IsOptional()
  eventId?: string;

  @ApiProperty({ example: 'order.paid.v1' })
  @IsString()
  @MaxLength(120)
  type: string;

  @ApiProperty({ type: Object })
  @IsOptional()
  payload?: Record<string, unknown>;
}

@ApiTags('Internal Webhooks')
@Controller({ path: 'internal/webhooks', version: VERSION_NEUTRAL })
export class InternalWebhooksController {
  constructor(
    private readonly webhooksService: WebhooksService,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Post('events')
  @ApiOperation({
    summary: 'Dispatch an outgoing webhook event (service-to-service)',
  })
  async dispatch(
    @Headers('x-internal-token') token: string | undefined,
    @Body() dto: InternalDispatchWebhookDto,
  ) {
    const expected = this.configService.getOrThrow<string>(
      'security.internalApiKey',
    );
    if (!expected || !timingSafeStringEqual(token, expected)) {
      throw new UnauthorizedException('Invalid internal token');
    }
    return {
      data: await this.webhooksService.dispatch({
        eventId: dto.eventId,
        type: dto.type,
        payload: dto.payload ?? {},
        source: 'internal',
      }),
    };
  }
}
