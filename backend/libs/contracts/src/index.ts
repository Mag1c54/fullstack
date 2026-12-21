/**
 * Shared Kafka event contracts.
 *
 * Event topic names are versioned (`<aggregate>.<action>.v1`). Retry topics
 * are derived by appending `.retry.<n>` and the dead-letter topic by appending
 * `.dlq`. Keeping these helpers in one place avoids topic drift between the
 * outbox publishers and the notification consumer.
 */

export const EVENT_TOPICS = {
  EMPLOYEE_CREATED: 'employee.created.v1',
  EMPLOYEE_UPDATED: 'employee.updated.v1',
  EMPLOYEE_DELETED: 'employee.deleted.v1',
  TASK_CREATED: 'task.created.v1',
  TASK_UPDATED: 'task.updated.v1',
  TASK_DELETED: 'task.deleted.v1',
} as const;

export type EventTopic = (typeof EVENT_TOPICS)[keyof typeof EVENT_TOPICS];

export const BASE_EVENT_TOPICS: readonly EventTopic[] = Object.values(EVENT_TOPICS);

export const MAX_RETRY_ATTEMPTS = 3;

export interface EmployeeEventPayload {
  employeeId: number;
  name?: string;
  email?: string;
  position?: string | null;
  status?: string;
  departmentId?: number | null;
}

export interface TaskEventPayload {
  taskId: number;
  title?: string;
  description?: string | null;
  status?: string;
  assignedEmployeeId?: number | null;
}

export interface EventEnvelope<TPayload extends object = object> {
  eventId: string;
  eventType: string;
  version: number;
  occurredAt: string;
  traceId?: string;
  payload: TPayload;
}

export interface BuildEnvelopeOptions {
  occurredAt?: string;
  traceId?: string;
}

function parseVersion(eventType: string): number {
  const match = /\.v(\d+)$/.exec(eventType);
  return match ? Number(match[1]) : 1;
}

export function buildEventEnvelope<TPayload extends object>(
  eventType: string,
  eventId: string,
  payload: TPayload,
  options: BuildEnvelopeOptions = {},
): EventEnvelope<TPayload> {
  return {
    eventId,
    eventType,
    version: parseVersion(eventType),
    occurredAt: options.occurredAt ?? new Date().toISOString(),
    ...(options.traceId ? { traceId: options.traceId } : {}),
    payload,
  };
}

export function baseEventTopic(topic: string): string {
  return topic.replace(/\.(retry\.\d+|dlq)$/, '');
}

export function buildRetryTopic(topic: string, attempt: number): string {
  return `${baseEventTopic(topic)}.retry.${attempt}`;
}

export function buildDlqTopic(topic: string): string {
  return `${baseEventTopic(topic)}.dlq`;
}

export function parseRetryAttempt(topic: string): number | null {
  const match = /\.retry\.(\d+)$/.exec(topic);
  if (!match) {
    return null;
  }
  const attempt = Number(match[1]);
  return Number.isInteger(attempt) && attempt > 0 ? attempt : null;
}

export function isRetryTopic(topic: string): boolean {
  return parseRetryAttempt(topic) !== null;
}

export function isDlqTopic(topic: string): boolean {
  return topic.endsWith('.dlq');
}

export function isBaseEventTopic(topic: string): boolean {
  return !isRetryTopic(topic) && !isDlqTopic(topic);
}

/**
 * Full list of topics that must exist in Kafka before services start.
 * Matches docker-compose `kafka-init` and test fixtures.
 */
export function listAllEventTopics(): string[] {
  const topics: string[] = [];
  for (const topic of BASE_EVENT_TOPICS) {
    topics.push(topic);
    for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt += 1) {
      topics.push(buildRetryTopic(topic, attempt));
    }
    topics.push(buildDlqTopic(topic));
  }
  return topics;
}

export function parseEventEnvelope(raw: unknown): EventEnvelope<Record<string, unknown>> | null {
  let value: unknown = raw;
  if (typeof raw === 'string' || Buffer.isBuffer(raw)) {
    try {
      value = JSON.parse(raw.toString());
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object') {
    return null;
  }
  const candidate = value as Partial<EventEnvelope<Record<string, unknown>>>;
  if (
    typeof candidate.eventId !== 'string' ||
    typeof candidate.eventType !== 'string' ||
    !candidate.payload ||
    typeof candidate.payload !== 'object'
  ) {
    return null;
  }
  return {
    eventId: candidate.eventId,
    eventType: candidate.eventType,
    version: typeof candidate.version === 'number' ? candidate.version : parseVersion(candidate.eventType),
    occurredAt: typeof candidate.occurredAt === 'string' ? candidate.occurredAt : new Date().toISOString(),
    ...(typeof candidate.traceId === 'string' ? { traceId: candidate.traceId } : {}),
    payload: candidate.payload as Record<string, unknown>,
  };
}
