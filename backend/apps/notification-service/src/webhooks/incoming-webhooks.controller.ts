import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import { WebhooksService } from './webhooks.service.js';

@ApiTags('Webhooks')
@Controller({ path: 'webhooks', version: '1' })
export class IncomingWebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

  @Public()
  @Post('incoming/:provider')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Receive a signed incoming webhook' })
  async receive(
    @Param('provider') provider: string,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Req() request: Request & { rawBody?: Buffer },
    @Body() body: Record<string, unknown>,
  ) {
    if (!request.rawBody?.length) {
      throw new BadRequestException('Raw request body is required');
    }
    const rawBody = request.rawBody.toString('utf8');
    const parsed = body && typeof body === 'object' ? body : {};
    return {
      data: await this.webhooksService.handleIncoming(
        provider,
        rawBody,
        headers,
        {
          id: typeof parsed.id === 'string' ? parsed.id : undefined,
          eventId:
            typeof parsed.eventId === 'string' ? parsed.eventId : undefined,
          type: typeof parsed.type === 'string' ? parsed.type : undefined,
          event: typeof parsed.event === 'string' ? parsed.event : undefined,
        },
      ),
    };
  }
}
