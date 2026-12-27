import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from '../orders/order.entity.js';
import { PaymentEvent } from './payment-event.entity.js';
import { PaymentRefund } from './payment-refund.entity.js';
import { Payment } from './payment.entity.js';
import {
  PaymentProviderService,
  YooKassaPaymentProvider,
} from './payment-provider.service.js';
import { PaymentWebhooksController } from './payment-webhooks.controller.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Payment, PaymentRefund, PaymentEvent, Order]),
  ],
  controllers: [PaymentsController, PaymentWebhooksController],
  providers: [PaymentsService, PaymentProviderService, YooKassaPaymentProvider],
  exports: [PaymentsService],
})
export class PaymentsModule {}
