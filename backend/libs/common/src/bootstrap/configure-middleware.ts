import type { MiddlewareConsumer } from '@nestjs/common';
import { RequestLoggingMiddleware } from '../common/middleware/request-logging.middleware.js';
import { MetricsMiddleware } from '../metrics/metrics.middleware.js';
import { TraceMiddleware } from '../tracing/trace.middleware.js';

/**
 * Registers the shared middleware chain (trace id -> metrics -> access log)
 * on every route of a service. Order matters: trace must run first so that
 * metrics and access logs can attach the correlation id.
 */
export function applyCommonMiddleware(consumer: MiddlewareConsumer): void {
  consumer
    .apply(TraceMiddleware, MetricsMiddleware, RequestLoggingMiddleware)
    .forRoutes('{*splat}');
}
