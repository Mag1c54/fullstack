export const WEBHOOK_EVENT_TYPES = [
  'order.created.v1',
  'order.paid.v1',
  'payment.succeeded.v1',
  'payment.refunded.v1',
  'notification.created.v1',
  'employee.created.v1',
  'employee.updated.v1',
  'employee.deleted.v1',
  'task.created.v1',
  'task.updated.v1',
  'task.deleted.v1',
] as const;

export type WebhookEventType = string;

export const WEBHOOK_RETRY_DELAYS_MS = [
  30_000, 120_000, 600_000, 3_600_000, 21_600_000,
] as const;

export const WEBHOOK_MAX_RESPONSE_BYTES = 64 * 1024;
export const WEBHOOK_RESPONSE_SNIPPET_LENGTH = 512;

export function webhookBackoffMs(attempt: number): number {
  const index = Math.max(
    0,
    Math.min(attempt - 1, WEBHOOK_RETRY_DELAYS_MS.length - 1),
  );
  return WEBHOOK_RETRY_DELAYS_MS[index];
}
