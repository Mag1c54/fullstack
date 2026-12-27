import { createHmac } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import type { DataSource, Repository } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '@app/common/common/interfaces/authenticated-user.interface.js';
import { Order } from '../orders/order.entity.js';
import { OrderStatus } from '../orders/order-status.enum.js';
import { UserRole } from '../users/user-role.enum.js';
import { PaymentEvent } from './payment-event.entity.js';
import { PaymentRefund } from './payment-refund.entity.js';
import { Payment } from './payment.entity.js';
import type { PaymentProviderService } from './payment-provider.service.js';
import { PaymentsService } from './payments.service.js';

const WEBHOOK_SECRET = 'test-webhook-secret';

const owner: AuthenticatedUser = {
  id: 1,
  email: 'user@example.com',
  role: UserRole.USER,
  name: 'User',
};

const admin: AuthenticatedUser = {
  id: 99,
  email: 'admin@example.com',
  role: UserRole.ADMIN,
  name: 'Admin',
};

function createPayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'payment-1',
    orderId: 6,
    userId: 1,
    provider: 'mock',
    providerPaymentId: 'mock-1',
    amountMinor: 5000,
    currency: 'RUB',
    status: 'pending',
    idempotencyKey: null,
    confirmationUrl: null,
    description: 'Order payment',
    paidAt: null,
    metadata: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  } as Payment;
}

function createOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 6,
    orderNumber: 'ORD-6',
    userId: 1,
    status: OrderStatus.PENDING,
    total: 50,
    ...overrides,
  } as Order;
}

function createService(
  options: { providerName?: string; payment?: Payment; order?: Order } = {},
) {
  const payments: Payment[] = options.payment ? [options.payment] : [];
  const refunds: PaymentRefund[] = [];
  const events: PaymentEvent[] = [];
  const orders: Order[] = options.order ? [options.order] : [createOrder()];

  const paymentsRepository = {
    findOne: vi.fn(async ({ where }: { where: Partial<Payment> }) => {
      return (
        payments.find(
          (item) =>
            (where.id === undefined || item.id === where.id) &&
            (where.idempotencyKey === undefined ||
              item.idempotencyKey === where.idempotencyKey) &&
            (where.providerPaymentId === undefined ||
              item.providerPaymentId === where.providerPaymentId),
        ) ?? null
      );
    }),
    create: vi.fn((data: Partial<Payment>) => data as Payment),
    save: vi.fn(async (entity: Payment) => {
      const existing = payments.findIndex((item) => item.id === entity.id);
      if (existing >= 0) {
        payments[existing] = entity;
      } else {
        if (!entity.id) entity.id = `payment-${payments.length + 1}`;
        payments.push(entity);
      }
      return entity;
    }),
    delete: vi.fn(async ({ id }: { id: string }) => {
      const index = payments.findIndex((item) => item.id === id);
      if (index >= 0) payments.splice(index, 1);
      return { affected: 1 };
    }),
    createQueryBuilder: vi.fn(() => {
      const builder = {
        where: vi.fn(() => builder),
        andWhere: vi.fn(() => builder),
        orderBy: vi.fn(() => builder),
        skip: vi.fn(() => builder),
        take: vi.fn(() => builder),
        getOne: vi.fn(async () => null),
        getManyAndCount: vi.fn(async () => [[], 0]),
      };
      return builder;
    }),
  };

  const refundsRepository = {
    findOne: vi.fn(async ({ where }: { where: Partial<PaymentRefund> }) => {
      return (
        refunds.find(
          (item) =>
            (where.id === undefined || item.id === where.id) &&
            (where.idempotencyKey === undefined ||
              item.idempotencyKey === where.idempotencyKey),
        ) ?? null
      );
    }),
    find: vi.fn(async ({ where }: { where: { paymentId: string } }) => {
      return refunds.filter((item) => item.paymentId === where.paymentId);
    }),
    create: vi.fn((data: Partial<PaymentRefund>) => data as PaymentRefund),
    save: vi.fn(async (entity: PaymentRefund) => {
      const existing = refunds.findIndex((item) => item.id === entity.id);
      if (existing >= 0) {
        refunds[existing] = entity;
      } else {
        if (!entity.id) entity.id = `refund-${refunds.length + 1}`;
        refunds.push(entity);
      }
      return entity;
    }),
  };

  const eventsRepository = {
    findOne: vi.fn(async ({ where }: { where: Partial<PaymentEvent> }) => {
      return (
        events.find(
          (item) =>
            item.provider === where.provider &&
            item.providerEventId === where.providerEventId,
        ) ?? null
      );
    }),
    create: vi.fn((data: Partial<PaymentEvent>) => data as PaymentEvent),
    save: vi.fn(async (entity: PaymentEvent) => {
      const existing = events.findIndex((item) => item.id === entity.id);
      if (existing >= 0) {
        events[existing] = entity;
      } else {
        if (!entity.id) entity.id = `event-${events.length + 1}`;
        events.push(entity);
      }
      return entity;
    }),
    delete: vi.fn(async ({ id }: { id: string }) => {
      const index = events.findIndex((item) => item.id === id);
      if (index >= 0) events.splice(index, 1);
      return { affected: 1 };
    }),
  };

  const ordersRepository = {
    findOne: vi.fn(async ({ where }: { where: { id: number } }) => {
      return orders.find((item) => item.id === where.id) ?? null;
    }),
  };

  const manager = {
    findOne: vi.fn(
      async (
        entity: unknown,
        { where }: { where: { id: string | number; paymentId?: string } },
      ) => {
        if (entity === Payment) {
          return payments.find((item) => item.id === where.id) ?? null;
        }
        if (entity === Order) {
          return orders.find((item) => item.id === where.id) ?? null;
        }
        if (entity === PaymentRefund) {
          return refunds.find((item) => item.id === where.id) ?? null;
        }
        return null;
      },
    ),
    find: vi.fn(
      async (
        entity: unknown,
        { where }: { where: { orderId?: number; paymentId?: string } },
      ) => {
        if (entity === Payment) {
          return payments.filter((item) => item.orderId === where.orderId);
        }
        if (entity === PaymentRefund) {
          return refunds.filter((item) => item.paymentId === where.paymentId);
        }
        return [];
      },
    ),
    create: vi.fn((entity: unknown, data: unknown) => {
      if (entity === Payment) return data as Payment;
      if (entity === PaymentRefund) return data as PaymentRefund;
      return data as Order;
    }),
    save: vi.fn(async (entity: Payment | Order | PaymentRefund) => {
      if (
        'orderId' in entity &&
        'amountMinor' in entity &&
        'provider' in entity
      ) {
        const payment = entity as Payment;
        const index = payments.findIndex((item) => item.id === payment.id);
        if (index >= 0) payments[index] = payment;
        else {
          if (!payment.id) payment.id = `payment-${payments.length + 1}`;
          payments.push(payment);
        }
      } else if ('orderNumber' in entity) {
        const order = entity as Order;
        const index = orders.findIndex((item) => item.id === order.id);
        if (index >= 0) orders[index] = order;
        else orders.push(order);
      } else {
        const refund = entity as PaymentRefund;
        const index = refunds.findIndex((item) => item.id === refund.id);
        if (index >= 0) refunds[index] = refund;
        else {
          if (!refund.id) refund.id = `refund-${refunds.length + 1}`;
          refunds.push(refund);
        }
      }
      return entity;
    }),
  };
  const dataSource = {
    transaction: vi.fn(
      async <T>(callback: (m: typeof manager) => Promise<T>): Promise<T> => {
        return callback(manager);
      },
    ),
  };

  const provider = {
    createPayment: vi.fn(async () => ({
      providerPaymentId: 'mock-1',
      status: 'pending' as const,
      confirmationUrl: 'http://localhost:5173/payments/6?mock=1',
    })),
    createRefund: vi.fn(async () => ({
      providerRefundId: 'mock-refund-1',
      status: 'succeeded' as const,
    })),
    getPayment: vi.fn(async () => ({
      providerPaymentId: 'mock-1',
      status: 'succeeded' as const,
      amountMinor: 5000,
      currency: 'RUB',
    })),
    cancelPayment: vi.fn(async () => ({ status: 'canceled' as const })),
  };
  const paymentProvider = {
    providerName: options.providerName ?? 'mock',
    provider,
  };

  const configService = {
    getOrThrow: vi.fn((key: string) => {
      if (key === 'payments.returnUrl') return 'http://localhost:5173/payments';
      if (key === 'payments.webhookSecret') return WEBHOOK_SECRET;
      throw new Error(`Unexpected config key ${key}`);
    }),
    get: vi.fn(() => undefined),
  };

  const service = new PaymentsService(
    paymentsRepository as unknown as Repository<Payment>,
    refundsRepository as unknown as Repository<PaymentRefund>,
    eventsRepository as unknown as Repository<PaymentEvent>,
    ordersRepository as unknown as Repository<Order>,
    dataSource as unknown as DataSource,
    paymentProvider as unknown as PaymentProviderService,
    configService as unknown as ConfigService,
  );

  return {
    service,
    payments,
    refunds,
    events,
    orders,
    paymentsRepository,
    refundsRepository,
    eventsRepository,
    ordersRepository,
    dataSource,
    manager,
    provider,
  };
}

describe('PaymentsService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns an existing payment for the same idempotency key and rejects foreign keys', async () => {
    const existing = createPayment({ idempotencyKey: 'key-1' });
    const { service, provider } = createService({ payment: existing });

    await expect(service.create(1, 6, 'key-1')).resolves.toBe(existing);
    expect(provider.createPayment).not.toHaveBeenCalled();
    await expect(service.create(2, 6, 'key-1')).rejects.toThrow(
      'Idempotency key belongs to another payment',
    );
  });

  it('creates a payment only for an owned pending order', async () => {
    const { service, provider, payments } = createService();

    const payment = await service.create(1, 6, 'key-2');
    expect(payment.status).toBe('pending');
    expect(payment.providerPaymentId).toBe('mock-1');
    expect(payment.amountMinor).toBe(5000);
    expect(payment.idempotencyKey).toBe('key-2');
    expect(payments).toHaveLength(1);
    expect(provider.createPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: 'key-2',
        amountMinor: 5000,
        currency: 'RUB',
        returnUrl: 'http://localhost:5173/payments/6',
      }),
    );

    const foreign = createService({ order: createOrder({ userId: 2 }) });
    await expect(foreign.service.create(1, 6)).rejects.toThrow(
      'Order with id 6 was not found',
    );

    const paid = createService({
      order: createOrder({ status: OrderStatus.PAID }),
    });
    await expect(paid.service.create(1, 6)).rejects.toThrow(
      'Only pending orders can be paid',
    );
  });

  it('hides other users payments and allows staff access', async () => {
    const payment = createPayment();
    const { service } = createService({ payment });

    await expect(service.findOne(payment.id, owner)).resolves.toBe(payment);
    await expect(
      service.findOne(payment.id, { ...owner, id: 2 }),
    ).rejects.toThrow('Payment with id payment-1 was not found');
    await expect(service.findOne(payment.id, admin)).resolves.toBe(payment);
  });

  it('creates partial refunds, recalculates status and validates the remaining amount', async () => {
    const payment = createPayment({
      status: 'succeeded',
      providerPaymentId: 'mock-1',
    });
    const { service, refunds, payments, provider } = createService({ payment });

    const refund = await service.refund(
      payment.id,
      { amountMinor: 2000, reason: 'Partial' },
      'rkey-1',
    );
    expect(refund.status).toBe('succeeded');
    expect(refund.amountMinor).toBe(2000);
    expect(refunds).toHaveLength(1);
    expect(payments[0]?.status).toBe('partially_refunded');
    expect(provider.createRefund).toHaveBeenCalledWith(
      expect.objectContaining({
        amountMinor: 2000,
        providerPaymentId: 'mock-1',
      }),
    );

    await expect(
      service.refund(payment.id, { amountMinor: 4000 }, 'rkey-2'),
    ).rejects.toThrow(
      'Refund amount exceeds the remaining refundable amount (3000)',
    );

    await expect(service.refund(payment.id, {}, 'rkey-1')).resolves.toBe(
      refund,
    );
    expect(refunds).toHaveLength(1);
  });

  it('rejects refunds for non-succeeded payments', async () => {
    const payment = createPayment({ status: 'pending' });
    const { service } = createService({ payment });
    await expect(service.refund(payment.id, {}, undefined)).rejects.toThrow(
      'A payment in status pending cannot be refunded',
    );
  });

  it('confirms a mock payment for its owner and marks the order as paid', async () => {
    const payment = createPayment();
    const { service, payments, orders, manager } = createService({ payment });

    const confirmed = await service.confirmMockPayment(payment.id, owner);
    expect(confirmed.status).toBe('succeeded');
    expect(confirmed.paidAt).toBeInstanceOf(Date);
    expect(payments[0]?.status).toBe('succeeded');
    expect(orders[0]?.status).toBe(OrderStatus.PAID);
    expect(manager.save).toHaveBeenCalled();

    await expect(
      service.confirmMockPayment(payment.id, { ...owner, id: 2 }),
    ).rejects.toThrow('Payment with id payment-1 was not found');

    const realProvider = createService({
      payment: createPayment(),
      providerName: 'yookassa',
    });
    await expect(
      realProvider.service.confirmMockPayment(payment.id, owner),
    ).rejects.toThrow('Mock payment confirmation is disabled');
  });

  it('verifies webhook signatures and deduplicates provider events', async () => {
    const payment = createPayment();
    const { service, events } = createService({ payment });
    const payload = {
      event: 'payment.succeeded',
      eventId: 'evt-1',
      object: {
        id: 'mock-1',
        status: 'succeeded',
        amount: { value: '50.00', currency: 'RUB' },
      },
    };
    const rawBody = JSON.stringify(payload);
    const signature = createHmac('sha256', WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex');

    await expect(
      service.handleWebhook('mock', rawBody, undefined, payload),
    ).rejects.toThrow('Missing payment webhook signature');
    await expect(
      service.handleWebhook('mock', rawBody, 'sha256=deadbeef', payload),
    ).rejects.toThrow('Invalid payment webhook signature');

    await expect(
      service.handleWebhook('mock', rawBody, `sha256=${signature}`, payload),
    ).resolves.toEqual({ accepted: true });
    expect(payment.status).toBe('succeeded');
    expect(events).toHaveLength(1);
    expect(events[0]?.processedAt).toBeInstanceOf(Date);

    await expect(
      service.handleWebhook('mock', rawBody, `sha256=${signature}`, payload),
    ).resolves.toEqual({ accepted: true, duplicate: true });
    expect(events).toHaveLength(1);
  });

  it('rejects webhook payloads with a mismatched amount and removes the event', async () => {
    const payment = createPayment();
    const { service, events } = createService({ payment });
    const payload = {
      event: 'payment.succeeded',
      eventId: 'evt-2',
      object: {
        id: 'mock-1',
        status: 'succeeded',
        amount: { value: '60.00', currency: 'RUB' },
      },
    };
    const rawBody = JSON.stringify(payload);
    const signature = createHmac('sha256', WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex');

    await expect(
      service.handleWebhook('mock', rawBody, signature, payload),
    ).rejects.toThrow('Payment amount mismatch');
    expect(events).toHaveLength(0);
    expect(payment.status).toBe('pending');
  });
});
