import type { EntityManager } from 'typeorm';
import { getTraceId } from '../tracing/trace-context.js';
import { OutboxEvent } from './outbox-event.entity.js';

export interface AppendOutboxEventInput {
  eventType: string;
  aggregateType?: string;
  aggregateId?: string | number;
  payload: object;
  traceId?: string;
}

/**
 * Appends a domain event to the transactional outbox inside the caller's
 * transaction. Must be called with the EntityManager of `dataSource.transaction`
 * so that the business mutation and the outbox row commit atomically.
 */
export async function appendOutboxEvent(
  manager: EntityManager,
  input: AppendOutboxEventInput,
): Promise<OutboxEvent> {
  const repository = manager.getRepository(OutboxEvent);
  const event = repository.create({
    eventType: input.eventType,
    aggregateType: input.aggregateType ?? null,
    aggregateId:
      input.aggregateId === undefined || input.aggregateId === null
        ? null
        : String(input.aggregateId),
    payload: input.payload,
    traceId: input.traceId ?? getTraceId() ?? null,
    published: false,
    processing: false,
    processingUntil: null,
    nextAttemptAt: new Date(),
    attempts: 0,
    lastError: null,
    publishedAt: null,
  });
  return repository.save(event);
}
