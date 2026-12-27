import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';
import type { AuthenticatedUser } from '@app/common/common/interfaces/authenticated-user.interface.js';
import {
  buildPaginationMeta,
  calculateSkip,
} from '@app/common/common/utils/pagination.js';
import { Order } from '../orders/order.entity.js';
import { OrderStatus } from '../orders/order-status.enum.js';
import { UserRole } from '../users/user-role.enum.js';
import type { QueryPaymentsDto, RefundPaymentDto } from './dto/payments.dto.js';
import { PaymentEvent } from './payment-event.entity.js';
import { PaymentRefund } from './payment-refund.entity.js';
import { Payment } from './payment.entity.js';
import { PaymentProviderService } from './payment-provider.service.js';
import type { PaymentRefundStatus, PaymentStatus } from './payment.types.js';

export interface PaymentWebhookPayload {
  event: string;
  eventId?: string;
  object?: {
    id: string;
    status?: string;
    amount?: { value: string; currency: string };
  };
}

const PAYMENT_TRANSITIONS: Record<PaymentStatus, readonly PaymentStatus[]> = {
  pending: [
    'pending',
    'waiting_for_capture',
    'succeeded',
    'canceled',
    'failed',
  ],
  waiting_for_capture: [
    'waiting_for_capture',
    'succeeded',
    'canceled',
    'failed',
  ],
  succeeded: ['partially_refunded', 'refunded'],
  partially_refunded: ['partially_refunded', 'refunded'],
  refunded: ['refunded'],
  canceled: ['canceled'],
  failed: ['failed'],
};

const REFUND_TRANSITIONS: Record<
  PaymentRefundStatus,
  readonly PaymentRefundStatus[]
> = {
  pending: ['pending', 'succeeded', 'canceled', 'failed'],
  succeeded: ['succeeded'],
  canceled: ['canceled'],
  failed: ['failed'],
};

const SUPPORTED_WEBHOOK_EVENTS = new Set([
  'payment.succeeded',
  'payment.canceled',
  'payment.waiting_for_capture',
  'payment.pending',
  'refund.succeeded',
  'refund.canceled',
]);

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger('Payments');

  constructor(
    @InjectRepository(Payment)
    private readonly paymentsRepository: Repository<Payment>,
    @InjectRepository(PaymentRefund)
    private readonly refundsRepository: Repository<PaymentRefund>,
    @InjectRepository(PaymentEvent)
    private readonly eventsRepository: Repository<PaymentEvent>,
    @InjectRepository(Order)
    private readonly ordersRepository: Repository<Order>,
    private readonly dataSource: DataSource,
    private readonly paymentProvider: PaymentProviderService,
    private readonly configService: ConfigService,
  ) {}

  private normalizeIdempotencyKey(raw: string | undefined): string | null {
    const key = raw?.trim();
    if (!key) {
      return null;
    }
    if (key.length > 255) {
      throw new BadRequestException(
        'Idempotency-Key must be at most 255 characters',
      );
    }
    return key;
  }

  private assertIdempotentPayment(
    existing: Payment,
    userId: number,
    orderId: number,
  ): Payment {
    if (existing.userId !== userId || existing.orderId !== orderId) {
      throw new ConflictException('Idempotency key belongs to another payment');
    }
    return existing;
  }

  private assertIdempotentRefund(
    existing: PaymentRefund,
    paymentId: string,
  ): PaymentRefund {
    if (existing.paymentId !== paymentId) {
      throw new ConflictException('Idempotency key belongs to another refund');
    }
    return existing;
  }

  async create(
    userId: number,
    orderId: number,
    idempotencyKeyHeader?: string,
  ): Promise<Payment> {
    const idempotencyKey = this.normalizeIdempotencyKey(idempotencyKeyHeader);
    if (idempotencyKey) {
      const existingByKey = await this.paymentsRepository.findOne({
        where: { idempotencyKey },
      });
      if (existingByKey) {
        return this.assertIdempotentPayment(existingByKey, userId, orderId);
      }
    }

    const provider = this.paymentProvider.provider;
    const returnBase = this.configService
      .getOrThrow<string>('payments.returnUrl')
      .replace(/\/+$/, '');

    let transactionResult: { payment?: Payment; error?: unknown };
    try {
      transactionResult = await this.dataSource.transaction(async (manager) => {
        // Serialize payment creation per order so concurrent requests cannot
        // create two active provider payments.
        const order = await manager.findOne(Order, {
          where: { id: orderId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!order) {
          throw new NotFoundException(`Order with id ${orderId} was not found`);
        }
        if (order.userId !== userId) {
          throw new NotFoundException(`Order with id ${orderId} was not found`);
        }
        if (idempotencyKey) {
          const existing = await manager.findOne(Payment, {
            where: { idempotencyKey },
          });
          if (existing) {
            return {
              payment: this.assertIdempotentPayment(existing, userId, orderId),
            };
          }
        }
        if (order.status !== OrderStatus.PENDING) {
          throw new ConflictException('Only pending orders can be paid');
        }

        const orderPayments = await manager.find(Payment, {
          where: { orderId },
        });
        const activePayment = orderPayments.find(
          (payment) =>
            payment.status === 'pending' ||
            payment.status === 'waiting_for_capture',
        );
        if (activePayment) {
          return { payment: activePayment };
        }

        const amountMinor = Math.round(Number(order.total) * 100);
        if (amountMinor <= 0) {
          throw new BadRequestException('Order total must be positive');
        }
        const returnUrl = `${returnBase}/${order.id}`;

        let payment = manager.create(Payment, {
          orderId: order.id,
          userId,
          provider: provider.name,
          providerPaymentId: null,
          amountMinor,
          currency: 'RUB',
          status: 'pending',
          idempotencyKey,
          confirmationUrl: null,
          description: `Оплата заказа ${order.orderNumber}`,
          paidAt: null,
          metadata: { orderNumber: order.orderNumber },
        });
        payment = await manager.save(payment);

        try {
          const result = await provider.createPayment({
            idempotencyKey: idempotencyKey ?? `payment:${payment.id}`,
            amountMinor,
            currency: 'RUB',
            description: payment.description ?? '',
            returnUrl,
            metadata: {
              orderId: String(order.id),
              orderNumber: order.orderNumber,
              paymentId: payment.id,
            },
          });
          payment.providerPaymentId = result.providerPaymentId;
          payment.status = result.status;
          payment.confirmationUrl = result.confirmationUrl;
          payment.metadata = {
            orderNumber: order.orderNumber,
            providerStatus: result.status,
          };
          payment = await manager.save(payment);
          return { payment };
        } catch (error) {
          // Keep a failed local record instead of deleting it: a provider
          // call may have succeeded before the network failed. Release the
          // idempotency key so the client can retry with the same key.
          payment.status = 'failed';
          payment.idempotencyKey = null;
          await manager.save(payment).catch(() => undefined);
          return { error };
        }
      });
    } catch (error) {
      if (this.isUniqueViolation(error) && idempotencyKey) {
        const existing = await this.paymentsRepository.findOne({
          where: { idempotencyKey },
        });
        if (existing) {
          return this.assertIdempotentPayment(existing, userId, orderId);
        }
      }
      throw error;
    }

    if (transactionResult.error) {
      throw transactionResult.error;
    }
    let payment = transactionResult.payment as Payment;
    if (payment.status === 'succeeded') {
      const changed = await this.applyPaymentStatus(payment.id, 'succeeded');
      payment = await this.findPaymentOrFail(payment.id);
      if (changed) {
        await this.notifyPaymentSucceeded(payment);
      }
    }

    this.logger.log(
      JSON.stringify({
        event: 'payment.created',
        paymentId: payment.id,
        orderId,
        provider: provider.name,
      }),
    );
    return payment;
  }

  async findAll(
    query: QueryPaymentsDto,
    actor: AuthenticatedUser,
  ): Promise<{
    items: Payment[];
    meta: ReturnType<typeof buildPaginationMeta>;
  }> {
    const builder = this.paymentsRepository.createQueryBuilder('payment');
    if (actor.role === UserRole.USER) {
      builder.andWhere('payment.userId = :userId', { userId: actor.id });
    } else if (query.orderId !== undefined) {
      builder.andWhere('payment.orderId = :orderId', {
        orderId: query.orderId,
      });
    }
    if (query.orderId !== undefined && actor.role === UserRole.USER) {
      builder.andWhere('payment.orderId = :orderId', {
        orderId: query.orderId,
      });
    }
    if (query.status) {
      builder.andWhere('payment.status = :status', { status: query.status });
    }
    builder
      .orderBy('payment.createdAt', 'DESC')
      .skip(calculateSkip(query.page, query.limit))
      .take(query.limit);
    const [items, total] = await builder.getManyAndCount();
    return {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async findOne(id: string, actor: AuthenticatedUser): Promise<Payment> {
    const payment = await this.findPaymentOrFail(id);
    if (actor.role === UserRole.USER && payment.userId !== actor.id) {
      throw new NotFoundException(`Payment with id ${id} was not found`);
    }
    return payment;
  }

  async refund(
    paymentId: string,
    dto: RefundPaymentDto,
    idempotencyKeyHeader: string | undefined,
  ): Promise<PaymentRefund> {
    const idempotencyKey = this.normalizeIdempotencyKey(idempotencyKeyHeader);
    if (idempotencyKey) {
      const existing = await this.refundsRepository.findOne({
        where: { idempotencyKey },
      });
      if (existing) {
        return this.assertIdempotentRefund(existing, paymentId);
      }
    }

    let transactionResult: { refund?: PaymentRefund; created?: boolean };
    try {
      transactionResult = await this.dataSource.transaction(async (manager) => {
        // Lock the payment so concurrent refunds cannot exceed the amount.
        const payment = await manager.findOne(Payment, {
          where: { id: paymentId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!payment) {
          throw new NotFoundException(
            `Payment with id ${paymentId} was not found`,
          );
        }
        if (idempotencyKey) {
          const existing = await manager.findOne(PaymentRefund, {
            where: { idempotencyKey },
          });
          if (existing) {
            return {
              refund: this.assertIdempotentRefund(existing, paymentId),
              created: false,
            };
          }
        }
        if (
          payment.status !== 'succeeded' &&
          payment.status !== 'partially_refunded'
        ) {
          throw new ConflictException(
            `A payment in status ${payment.status} cannot be refunded`,
          );
        }
        if (!payment.providerPaymentId) {
          throw new ConflictException('The payment has no provider payment id');
        }

        const refunds = await manager.find(PaymentRefund, {
          where: { paymentId: payment.id },
        });
        const committed = refunds
          .filter(
            (item) => item.status === 'succeeded' || item.status === 'pending',
          )
          .reduce((sum, item) => sum + item.amountMinor, 0);
        const remaining = payment.amountMinor - committed;
        if (remaining <= 0) {
          throw new ConflictException('The payment is already fully refunded');
        }
        const requested = dto.amountMinor ?? remaining;
        if (requested > remaining) {
          throw new BadRequestException(
            `Refund amount exceeds the remaining refundable amount (${remaining})`,
          );
        }

        const saved = await manager.save(
          manager.create(PaymentRefund, {
            paymentId: payment.id,
            providerRefundId: null,
            amountMinor: requested,
            currency: payment.currency,
            status: 'pending',
            reason: dto.reason ?? null,
            idempotencyKey,
          }),
        );
        return { refund: saved, created: true };
      });
    } catch (error) {
      if (this.isUniqueViolation(error) && idempotencyKey) {
        const existing = await this.refundsRepository.findOne({
          where: { idempotencyKey },
        });
        if (existing) {
          return this.assertIdempotentRefund(existing, paymentId);
        }
      }
      throw error;
    }

    let refund = transactionResult.refund as PaymentRefund;
    if (!transactionResult.created) {
      return refund;
    }

    const payment = await this.findPaymentOrFail(paymentId);
    if (!payment.providerPaymentId) {
      throw new ConflictException('The payment has no provider payment id');
    }

    try {
      const provider = this.paymentProvider.provider;
      const result = await provider.createRefund({
        idempotencyKey: idempotencyKey ?? `refund:${refund.id}`,
        providerPaymentId: payment.providerPaymentId,
        amountMinor: refund.amountMinor,
        currency: refund.currency,
        description: dto.reason,
      });
      refund.providerRefundId = result.providerRefundId;
      refund.status = result.status;
      refund = await this.refundsRepository.save(refund);
      await this.recalculatePaymentAfterRefund(payment.id);
      this.logger.log(
        JSON.stringify({
          event: 'payment.refunded',
          paymentId: payment.id,
          refundId: refund.id,
          amountMinor: refund.amountMinor,
          status: refund.status,
        }),
      );
      return refund;
    } catch (error) {
      refund.status = 'failed';
      // Free the idempotency key so the same request can be retried safely;
      // the provider receives the same key again and deduplicates it.
      refund.idempotencyKey = null;
      await this.refundsRepository.save(refund).catch(() => undefined);
      throw error;
    }
  }

  async confirmMockPayment(
    paymentId: string,
    actor: AuthenticatedUser,
  ): Promise<Payment> {
    if (this.paymentProvider.providerName !== 'mock') {
      throw new ForbiddenException('Mock payment confirmation is disabled');
    }
    const payment = await this.findPaymentOrFail(paymentId);
    if (payment.provider !== 'mock') {
      throw new ForbiddenException('Mock payment confirmation is disabled');
    }
    if (actor.role === UserRole.USER && payment.userId !== actor.id) {
      throw new NotFoundException(`Payment with id ${paymentId} was not found`);
    }
    if (payment.status === 'succeeded') {
      return payment;
    }
    if (
      payment.status !== 'pending' &&
      payment.status !== 'waiting_for_capture'
    ) {
      throw new ConflictException(
        `A payment in status ${payment.status} cannot be confirmed`,
      );
    }
    const changed = await this.applyPaymentStatus(payment.id, 'succeeded');
    const updated = await this.findPaymentOrFail(payment.id);
    if (changed) {
      await this.notifyPaymentSucceeded(updated);
    }
    return updated;
  }

  /**
   * Called after an order is cancelled: cancels unpaid payments and starts
   * idempotent refunds for captured payments.
   */
  async handleOrderCancelled(orderId: number): Promise<void> {
    const payments = await this.paymentsRepository.find({ where: { orderId } });
    for (const payment of payments) {
      if (
        payment.status !== 'pending' &&
        payment.status !== 'waiting_for_capture'
      ) {
        continue;
      }
      if (!payment.providerPaymentId) {
        await this.applyPaymentStatus(payment.id, 'canceled');
        continue;
      }
      try {
        const provider = this.paymentProvider.provider;
        const result = await provider.cancelPayment(payment.providerPaymentId);
        await this.applyPaymentStatus(payment.id, result.status);
      } catch (error) {
        this.logger.warn(
          JSON.stringify({
            event: 'payment.cancel_on_order_cancel_failed',
            paymentId: payment.id,
            orderId,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
        await this.applyPaymentStatus(payment.id, 'canceled');
      }
    }

    const refreshed = await this.paymentsRepository.find({
      where: { orderId },
    });
    for (const payment of refreshed) {
      if (
        payment.status !== 'succeeded' &&
        payment.status !== 'partially_refunded'
      ) {
        continue;
      }
      if (!payment.providerPaymentId) {
        continue;
      }
      const refunds = await this.refundsRepository.find({
        where: { paymentId: payment.id },
      });
      const committed = refunds
        .filter(
          (item) => item.status === 'succeeded' || item.status === 'pending',
        )
        .reduce((sum, item) => sum + item.amountMinor, 0);
      if (payment.amountMinor - committed <= 0) {
        continue;
      }
      try {
        await this.refund(
          payment.id,
          { reason: 'Order cancelled' },
          `order-cancel:${payment.id}`,
        );
      } catch (error) {
        this.logger.error(
          JSON.stringify({
            event: 'payment.refund_on_order_cancel_failed',
            paymentId: payment.id,
            orderId,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      }
    }
  }

  async handleWebhook(
    providerValue: string,
    rawBody: string,
    signature: string | undefined,
    payload: PaymentWebhookPayload,
  ): Promise<{ accepted: true; duplicate?: boolean }> {
    if (providerValue !== 'mock' && providerValue !== 'yookassa') {
      throw new NotFoundException(
        `Payment provider ${providerValue} is not supported`,
      );
    }
    if (!rawBody) {
      throw new BadRequestException('Raw webhook body is required');
    }
    if (providerValue === 'mock') {
      if (this.paymentProvider.providerName !== 'mock') {
        throw new ForbiddenException('Mock payment webhooks are disabled');
      }
      this.verifyWebhookSignature(rawBody, signature);
    } else if (this.paymentProvider.providerName !== 'yookassa') {
      throw new ForbiddenException('YooKassa payment webhooks are disabled');
    }

    const object = payload.object;
    if (!object?.id || !payload.event) {
      throw new BadRequestException('Invalid payment webhook payload');
    }
    if (!SUPPORTED_WEBHOOK_EVENTS.has(payload.event)) {
      throw new BadRequestException(
        `Unsupported payment webhook event: ${payload.event}`,
      );
    }

    const providerEventId =
      payload.eventId ?? `${payload.event}:${object.id}:${object.status ?? ''}`;
    const existingEvent = await this.eventsRepository.findOne({
      where: { provider: providerValue, providerEventId },
    });
    if (existingEvent) {
      if (existingEvent.processedAt) {
        return { accepted: true, duplicate: true };
      }
      throw new ConflictException('Payment webhook is already being processed');
    }

    let event: PaymentEvent;
    try {
      event = await this.eventsRepository.save(
        this.eventsRepository.create({
          provider: providerValue,
          providerEventId,
          eventType: payload.event,
          payload: payload as unknown as Record<string, unknown>,
          processedAt: null,
        }),
      );
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        const raced = await this.eventsRepository.findOne({
          where: { provider: providerValue, providerEventId },
        });
        if (raced?.processedAt) {
          return { accepted: true, duplicate: true };
        }
        throw new ConflictException(
          'Payment webhook is already being processed',
        );
      }
      throw error;
    }

    try {
      if (payload.event.startsWith('refund.')) {
        await this.processRefundWebhook(providerValue, payload);
      } else {
        await this.processPaymentWebhook(providerValue, payload);
      }
      event.processedAt = new Date();
      await this.eventsRepository.save(event);
      return { accepted: true };
    } catch (error) {
      await this.eventsRepository
        .delete({ id: event.id })
        .catch(() => undefined);
      throw error;
    }
  }

  private async processPaymentWebhook(
    providerValue: string,
    payload: PaymentWebhookPayload,
  ): Promise<void> {
    const object = payload.object as NonNullable<
      PaymentWebhookPayload['object']
    >;
    const payment = await this.paymentsRepository.findOne({
      where: { providerPaymentId: object.id },
    });
    if (!payment) {
      this.logger.warn(
        JSON.stringify({
          event: 'payment.webhook.unknown_payment',
          provider: providerValue,
          providerPaymentId: object.id,
        }),
      );
      return;
    }
    if (payment.provider !== providerValue) {
      throw new BadRequestException('Payment provider mismatch');
    }

    let status: PaymentStatus | null;
    let amountMinor: number | null;
    let currency: string;

    if (providerValue === 'yookassa') {
      // YooKassa does not sign webhooks: verify the state directly with the
      // provider API and compare it to our local payment.
      const provider = this.paymentProvider.provider;
      const state = await provider.getPayment(object.id);
      status = state.status;
      amountMinor = state.amountMinor;
      currency = state.currency;
    } else {
      if (!object.amount?.value || !object.amount.currency) {
        throw new BadRequestException('Payment amount is required');
      }
      amountMinor = this.amountFromPayload(object.amount);
      if (amountMinor === null) {
        throw new BadRequestException('Invalid payment amount');
      }
      currency = object.amount.currency;
      status = this.statusFromPayload(payload);
    }

    if (amountMinor !== payment.amountMinor) {
      throw new BadRequestException('Payment amount mismatch');
    }
    if (currency !== payment.currency) {
      throw new BadRequestException('Payment currency mismatch');
    }
    if (!status) {
      return;
    }

    const changed = await this.applyPaymentStatus(payment.id, status);
    if (status === 'succeeded' && changed) {
      const updated = await this.findPaymentOrFail(payment.id);
      await this.notifyPaymentSucceeded(updated);
      await this.refundIfOrderCancelled(updated);
    }
  }

  private async refundIfOrderCancelled(payment: Payment): Promise<void> {
    const order = await this.ordersRepository.findOne({
      where: { id: payment.orderId },
    });
    if (!order || order.status !== OrderStatus.CANCELLED) {
      return;
    }
    try {
      await this.refund(
        payment.id,
        { reason: 'Order cancelled' },
        `order-cancel:${payment.id}`,
      );
    } catch (error) {
      this.logger.error(
        JSON.stringify({
          event: 'payment.refund_on_cancelled_order_failed',
          paymentId: payment.id,
          orderId: payment.orderId,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  private async processRefundWebhook(
    providerValue: string,
    payload: PaymentWebhookPayload,
  ): Promise<void> {
    const object = payload.object as NonNullable<
      PaymentWebhookPayload['object']
    >;
    const refund = await this.refundsRepository.findOne({
      where: { providerRefundId: object.id },
    });
    if (!refund) {
      this.logger.warn(
        JSON.stringify({
          event: 'payment.webhook.unknown_refund',
          provider: providerValue,
          providerRefundId: object.id,
        }),
      );
      return;
    }
    const nextStatus: PaymentRefundStatus =
      payload.event === 'refund.succeeded' ? 'succeeded' : 'canceled';

    if (object.amount) {
      const amountMinor = this.amountFromPayload(object.amount);
      if (amountMinor !== null && amountMinor !== refund.amountMinor) {
        throw new BadRequestException('Refund amount mismatch');
      }
      if (object.amount.currency !== refund.currency) {
        throw new BadRequestException('Refund currency mismatch');
      }
    } else if (providerValue === 'mock') {
      throw new BadRequestException('Refund amount is required');
    }

    if (refund.status === nextStatus) {
      await this.recalculatePaymentAfterRefund(refund.paymentId);
      return;
    }
    if (!REFUND_TRANSITIONS[refund.status].includes(nextStatus)) {
      this.logger.warn(
        JSON.stringify({
          event: 'payment.webhook.refund_transition_ignored',
          refundId: refund.id,
          from: refund.status,
          to: nextStatus,
        }),
      );
      return;
    }
    refund.status = nextStatus;
    await this.refundsRepository.save(refund);
    await this.recalculatePaymentAfterRefund(refund.paymentId);
  }

  private async applyPaymentStatus(
    paymentId: string,
    status: PaymentStatus,
  ): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const payment = await manager.findOne(Payment, {
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!payment) {
        return false;
      }
      if (
        payment.status === status &&
        (status !== 'succeeded' || payment.paidAt)
      ) {
        return false;
      }
      if (!PAYMENT_TRANSITIONS[payment.status].includes(status)) {
        this.logger.warn(
          JSON.stringify({
            event: 'payment.status_transition_ignored',
            paymentId: payment.id,
            from: payment.status,
            to: status,
          }),
        );
        return false;
      }
      payment.status = status;
      if (status === 'succeeded' && !payment.paidAt) {
        payment.paidAt = new Date();
      }
      await manager.save(payment);
      if (status === 'succeeded') {
        const order = await manager.findOne(Order, {
          where: { id: payment.orderId },
          lock: { mode: 'pessimistic_write' },
        });
        if (order && order.status === OrderStatus.PENDING) {
          order.status = OrderStatus.PAID;
          await manager.save(order);
          this.logger.log(
            JSON.stringify({
              event: 'order.paid',
              orderId: order.id,
              paymentId: payment.id,
            }),
          );
        }
      }
      return true;
    });
  }

  private async recalculatePaymentAfterRefund(
    paymentId: string,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const payment = await manager.findOne(Payment, {
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!payment) {
        return;
      }
      const refunds = await manager.find(PaymentRefund, {
        where: { paymentId },
      });
      const succeeded = refunds
        .filter((item) => item.status === 'succeeded')
        .reduce((sum, item) => sum + item.amountMinor, 0);
      let status: PaymentStatus = payment.status;
      if (succeeded >= payment.amountMinor) {
        status = 'refunded';
      } else if (succeeded > 0) {
        status = 'partially_refunded';
      }
      if (
        status !== payment.status &&
        (payment.status === 'succeeded' ||
          payment.status === 'partially_refunded' ||
          payment.status === 'refunded')
      ) {
        payment.status = status;
        await manager.save(payment);
      }
    });
  }

  private statusFromPayload(
    payload: PaymentWebhookPayload,
  ): PaymentStatus | null {
    const objectStatus = payload.object?.status;
    if (objectStatus) {
      switch (objectStatus) {
        case 'pending':
          return 'pending';
        case 'waiting_for_capture':
          return 'waiting_for_capture';
        case 'succeeded':
          return 'succeeded';
        case 'canceled':
          return 'canceled';
        case 'refunded':
          return 'refunded';
        case 'partially_refunded':
          return 'partially_refunded';
        default:
          return 'failed';
      }
    }
    switch (payload.event) {
      case 'payment.succeeded':
        return 'succeeded';
      case 'payment.canceled':
        return 'canceled';
      case 'payment.waiting_for_capture':
        return 'waiting_for_capture';
      case 'payment.pending':
        return 'pending';
      default:
        return null;
    }
  }

  private amountFromPayload(
    amount: { value: string; currency: string } | undefined,
  ): number | null {
    if (!amount?.value) {
      return null;
    }
    const parsed = Number(amount.value);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return null;
    }
    return Math.round(parsed * 100);
  }

  private verifyWebhookSignature(
    rawBody: string,
    signature: string | undefined,
  ): void {
    const secret = this.configService.getOrThrow<string>(
      'payments.webhookSecret',
    );
    if (!secret) {
      throw new UnauthorizedException(
        'Payment webhook signature verification is not configured',
      );
    }
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    const provided = signature?.replace(/^sha256=/, '').trim();
    if (!provided) {
      throw new UnauthorizedException('Missing payment webhook signature');
    }
    const left = Buffer.from(provided);
    const right = Buffer.from(expected);
    if (left.length !== right.length || !timingSafeEqual(left, right)) {
      throw new UnauthorizedException('Invalid payment webhook signature');
    }
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === '23505'
    );
  }

  private async notifyPaymentSucceeded(payment: Payment): Promise<void> {
    await this.notifyUser(
      payment.userId,
      'payment.succeeded',
      'Заказ оплачен',
      `Платёж по заказу #${payment.orderId} успешно получен`,
      {
        paymentId: payment.id,
        orderId: payment.orderId,
        amountMinor: payment.amountMinor,
      },
      `payment:${payment.id}:succeeded`,
    );
  }

  private async notifyUser(
    userId: number,
    type: string,
    title: string,
    body: string,
    data: Record<string, unknown>,
    dedupeKey: string,
  ): Promise<void> {
    const baseUrl = this.configService
      .get<string>('services.notificationUrl')
      ?.replace(/\/+$/, '');
    if (!baseUrl) {
      return;
    }
    try {
      const token = this.configService.getOrThrow<string>(
        'security.internalApiKey',
      );
      const response = await fetch(`${baseUrl}/api/internal/notifications`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-token': token,
        },
        body: JSON.stringify({ userId, type, title, body, data, dedupeKey }),
        signal: AbortSignal.timeout(2000),
      });
      if (!response.ok) {
        this.logger.warn(
          JSON.stringify({
            event: 'payment.notify_failed',
            status: response.status,
          }),
        );
      }
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: 'payment.notify_failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  private async findPaymentOrFail(id: string): Promise<Payment> {
    const payment = await this.paymentsRepository.findOne({ where: { id } });
    if (!payment) {
      throw new NotFoundException(`Payment with id ${id} was not found`);
    }
    return payment;
  }
}
