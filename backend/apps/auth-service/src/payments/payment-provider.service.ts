import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import type {
  CreateProviderPaymentInput,
  CreateProviderPaymentResult,
  CreateProviderRefundInput,
  CreateProviderRefundResult,
  PaymentProvider,
  PaymentProviderName,
  PaymentRefundStatus,
  PaymentStatus,
  ProviderPaymentState,
} from './payment.types.js';

interface YooKassaPaymentResponse {
  id: string;
  status: string;
  paid?: boolean;
  amount?: { value: string; currency: string };
  confirmation?: { confirmation_url?: string };
}

interface YooKassaRefundResponse {
  id: string;
  status: string;
}

function mapYooKassaStatus(status: string): PaymentStatus {
  switch (status) {
    case 'pending':
      return 'pending';
    case 'waiting_for_capture':
      return 'waiting_for_capture';
    case 'succeeded':
      return 'succeeded';
    case 'canceled':
      return 'canceled';
    default:
      return 'failed';
  }
}

function mapRefundStatus(status: string): PaymentRefundStatus {
  switch (status) {
    case 'pending':
      return 'pending';
    case 'succeeded':
      return 'succeeded';
    case 'canceled':
      return 'canceled';
    default:
      return 'failed';
  }
}

export class MockPaymentProvider implements PaymentProvider {
  readonly name: PaymentProviderName = 'mock';

  async createPayment(
    input: CreateProviderPaymentInput,
  ): Promise<CreateProviderPaymentResult> {
    const providerPaymentId = `mock_${randomBytes(12).toString('hex')}`;
    const separator = input.returnUrl.includes('?') ? '&' : '?';
    return {
      providerPaymentId,
      status: 'pending',
      confirmationUrl: `${input.returnUrl}${separator}paymentId=${providerPaymentId}&mock=1`,
    };
  }

  async getPayment(providerPaymentId: string): Promise<ProviderPaymentState> {
    return {
      providerPaymentId,
      status: 'pending',
      amountMinor: 0,
      currency: 'RUB',
      paid: false,
    };
  }

  async cancelPayment(
    _providerPaymentId: string,
  ): Promise<{ status: PaymentStatus }> {
    return { status: 'canceled' };
  }

  async createRefund(
    _input: CreateProviderRefundInput,
  ): Promise<CreateProviderRefundResult> {
    return {
      providerRefundId: `mock_refund_${randomBytes(10).toString('hex')}`,
      status: 'succeeded',
    };
  }
}

export class YooKassaPaymentProvider implements PaymentProvider {
  readonly name: PaymentProviderName = 'yookassa';
  private readonly logger = new Logger('YooKassa');

  constructor(private readonly configService: ConfigService) {}

  private get apiUrl(): string {
    return this.configService
      .getOrThrow<string>('payments.yookassaApiUrl')
      .replace(/\/+$/, '');
  }

  private get authHeader(): string {
    const shopId = this.configService.getOrThrow<string>(
      'payments.yookassaShopId',
    );
    const secretKey = this.configService.getOrThrow<string>(
      'payments.yookassaSecretKey',
    );
    if (!shopId || !secretKey) {
      throw new BadRequestException('YooKassa credentials are not configured');
    }
    return `Basic ${Buffer.from(`${shopId}:${secretKey}`).toString('base64')}`;
  }

  private async request<T>(
    path: string,
    method: 'GET' | 'POST',
    idempotencyKey: string | undefined,
    body?: unknown,
  ): Promise<T> {
    const headers: Record<string, string> = {
      Authorization: this.authHeader,
      'content-type': 'application/json',
    };
    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }
    const response = await fetch(`${this.apiUrl}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      this.logger.warn(
        JSON.stringify({
          event: 'payments.yookassa.error',
          path,
          status: response.status,
        }),
      );
      throw new BadRequestException(
        `YooKassa request failed with ${response.status}${text ? `: ${text.slice(0, 200)}` : ''}`,
      );
    }
    return (await response.json()) as T;
  }

  private amount(amountMinor: number, currency: string) {
    return { value: (amountMinor / 100).toFixed(2), currency };
  }

  async createPayment(
    input: CreateProviderPaymentInput,
  ): Promise<CreateProviderPaymentResult> {
    const payload = await this.request<YooKassaPaymentResponse>(
      '/payments',
      'POST',
      input.idempotencyKey,
      {
        amount: this.amount(input.amountMinor, input.currency),
        capture: true,
        confirmation: { type: 'redirect', return_url: input.returnUrl },
        description: input.description,
        metadata: input.metadata,
      },
    );
    return {
      providerPaymentId: payload.id,
      status: mapYooKassaStatus(payload.status),
      confirmationUrl: payload.confirmation?.confirmation_url ?? null,
    };
  }

  async getPayment(providerPaymentId: string): Promise<ProviderPaymentState> {
    const payload = await this.request<YooKassaPaymentResponse>(
      `/payments/${encodeURIComponent(providerPaymentId)}`,
      'GET',
      undefined,
    );
    const value = payload.amount?.value ?? '0';
    return {
      providerPaymentId: payload.id,
      status: mapYooKassaStatus(payload.status),
      amountMinor: Math.round(Number(value) * 100),
      currency: payload.amount?.currency ?? 'RUB',
      paid: payload.paid === true || payload.status === 'succeeded',
    };
  }

  async cancelPayment(
    providerPaymentId: string,
  ): Promise<{ status: PaymentStatus }> {
    const payload = await this.request<YooKassaPaymentResponse>(
      `/payments/${encodeURIComponent(providerPaymentId)}/cancel`,
      'POST',
      undefined,
    );
    return { status: mapYooKassaStatus(payload.status) };
  }

  async createRefund(
    input: CreateProviderRefundInput,
  ): Promise<CreateProviderRefundResult> {
    const payload = await this.request<YooKassaRefundResponse>(
      '/refunds',
      'POST',
      input.idempotencyKey,
      {
        payment_id: input.providerPaymentId,
        amount: this.amount(input.amountMinor, input.currency),
        ...(input.description ? { description: input.description } : {}),
      },
    );
    return {
      providerRefundId: payload.id,
      status: mapRefundStatus(payload.status),
    };
  }
}

@Injectable()
export class PaymentProviderService {
  constructor(
    private readonly configService: ConfigService,
    private readonly yooKassaProvider: YooKassaPaymentProvider,
  ) {}

  get providerName(): PaymentProviderName {
    const configured =
      this.configService.get<string>('payments.provider') ?? 'mock';
    const nodeEnv =
      this.configService.get<string>('app.nodeEnv') ?? 'development';
    if (configured === 'yookassa') {
      const shopId = this.configService.get<string>('payments.yookassaShopId');
      const secretKey = this.configService.get<string>(
        'payments.yookassaSecretKey',
      );
      if (!shopId || !secretKey) {
        throw new ServiceUnavailableException(
          'YooKassa credentials are not configured',
        );
      }
      return 'yookassa';
    }
    if (configured === 'mock') {
      if (nodeEnv === 'production') {
        throw new ServiceUnavailableException(
          'Mock payment provider is disabled in production',
        );
      }
      return 'mock';
    }
    throw new ServiceUnavailableException(
      `Unsupported payment provider: ${configured}`,
    );
  }

  get provider(): PaymentProvider {
    if (this.providerName === 'yookassa') {
      return this.yooKassaProvider;
    }
    return new MockPaymentProvider();
  }
}
