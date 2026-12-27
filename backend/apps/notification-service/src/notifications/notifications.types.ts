import type { EventEnvelope } from '@app/contracts/index.js';

export interface NotificationJobData {
  envelope: EventEnvelope<Record<string, unknown>>;
  /** Number of Kafka retries already consumed for this event (0 = first delivery). */
  attempt: number;
}

function safeJobPart(value: string): string {
  return value.replace(/[^a-zA-Z0-9_.-]/g, '-').slice(0, 120);
}

export function buildNotificationJobId(
  eventType: string,
  eventId: string,
  attempt: number,
): string {
  return `notification-event-${safeJobPart(eventType)}-${safeJobPart(eventId)}-a${attempt}`;
}
