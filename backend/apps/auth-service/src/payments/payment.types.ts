export const PAYMENT_STATUSES = [
  'pending',
  'waiting_for_capture',
  'succeeded',
  'canceled',
  'failed',
  'refunded',
  'partially_refunded',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_REFUND_STATUSES = [
  'pending',
  'succeeded',
  'canceled',
  'failed',
] as const;
export type PaymentRefundStatus = (typeof PAYMENT_REFUND_STATUSES)[number];

export const PAYMENT_PROVIDERS = ['mock', 'yookassa'] as const;
export type PaymentProviderName = (typeof PAYMENT_PROVIDERS)[number];

export interface CreateProviderPaymentInput {
  idempotencyKey: string;
  amountMinor: number;
  currency: string;
  description: string;
  returnUrl: string;
  metadata: Record<string, string>;
}

export interface CreateProviderPaymentResult {
  providerPaymentId: string;
  status: PaymentStatus;
  confirmationUrl: string | null;
}

export interface ProviderPaymentState {
  providerPaymentId: string;
  status: PaymentStatus;
  amountMinor: number;
  currency: string;
  paid: boolean;
}

export interface CreateProviderRefundInput {
  idempotencyKey: string;
  providerPaymentId: string;
  amountMinor: number;
  currency: string;
  description?: string;
}

export interface CreateProviderRefundResult {
  providerRefundId: string;
  status: PaymentRefundStatus;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  createPayment(
    input: CreateProviderPaymentInput,
  ): Promise<CreateProviderPaymentResult>;
  getPayment(providerPaymentId: string): Promise<ProviderPaymentState>;
  cancelPayment(providerPaymentId: string): Promise<{ status: PaymentStatus }>;
  createRefund(
    input: CreateProviderRefundInput,
  ): Promise<CreateProviderRefundResult>;
}
