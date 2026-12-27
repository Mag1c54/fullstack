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
import { PaymentWebhookDto } from './dto/payments.dto.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('Payment Webhooks')
@Controller({ path: 'payments/webhooks', version: '1' })
export class PaymentWebhooksController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Public()
  @Post(':provider')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Incoming payment provider webhook' })
  async handle(
    @Param('provider') provider: string,
    @Headers('x-payment-webhook-signature') signature: string | undefined,
    @Body() dto: PaymentWebhookDto,
    @Req() request: Request & { rawBody?: Buffer },
  ) {
    if (!request.rawBody) {
      throw new BadRequestException('Raw webhook body is required');
    }
    const rawBody = request.rawBody.toString('utf8');
    return {
      data: await this.paymentsService.handleWebhook(
        provider,
        rawBody,
        signature,
        dto,
      ),
    };
  }
}
