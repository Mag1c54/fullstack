import type { EventEnvelope } from '@app/contracts/index.js';

export interface NotificationJobData {
  envelope: EventEnvelope<Record<string, unknown>>;
  /** Number of Kafka retries already consumed for this event (0 = first delivery). */
  attempt: number;
}

export function buildNotificationJobId(eventType: string, eventId: string): string {
  return `notification-event-${eventType}-${eventId}`;
}
