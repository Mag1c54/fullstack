import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IncomingWebhookEvent } from './incoming-webhook-event.entity.js';
import { IncomingWebhooksController } from './incoming-webhooks.controller.js';
import { InternalWebhooksController } from './internal-webhooks.controller.js';
import { SsrfValidatorService } from './ssrf-validator.service.js';
import { WebhookCryptoService } from './webhook-crypto.service.js';
import { WebhookDeliveryAttempt } from './webhook-delivery-attempt.entity.js';
import { WebhookDelivery } from './webhook-delivery.entity.js';
import { WebhookEndpoint } from './webhook-endpoint.entity.js';
import { WebhookEvent } from './webhook-event.entity.js';
import { WebhooksConsumer } from './webhooks.consumer.js';
import { WebhooksController } from './webhooks.controller.js';
import { WebhooksProcessor } from './webhooks.processor.js';
import { WebhooksService } from './webhooks.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      WebhookEndpoint,
      WebhookDelivery,
      WebhookDeliveryAttempt,
      WebhookEvent,
      IncomingWebhookEvent,
    ]),
  ],
  controllers: [
    WebhooksController,
    IncomingWebhooksController,
    InternalWebhooksController,
  ],
  providers: [
    WebhooksService,
    WebhookCryptoService,
    SsrfValidatorService,
    WebhooksProcessor,
    WebhooksConsumer,
  ],
  exports: [WebhooksService],
})
export class WebhooksModule {}
