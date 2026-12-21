import { describe, expect, it } from 'vitest';
import { MetricsService } from './metrics.service.js';

describe('MetricsService', () => {
  const service = new MetricsService();

  it('exposes default Node.js process metrics and Prometheus content type', async () => {
    const metrics = await service.getMetrics();

    expect(metrics).toContain('process_cpu_user_seconds_total');
    expect(metrics).toContain('process_resident_memory_bytes');
    expect(metrics).toContain('nodejs_eventloop_lag_seconds');
    expect(metrics).toContain('nodejs_heap_size_used_bytes');
    expect(metrics).toContain('app_uptime_seconds');
    expect(service.getContentType()).toContain('text/plain');
  });

  it('records HTTP request counts, durations and 4xx/5xx errors', async () => {
    service.startHttpRequest();
    service.finishHttpRequest({
      method: 'GET',
      route: '/health',
      statusCode: 200,
      durationSeconds: 0.012,
    });

    service.startHttpRequest();
    service.finishHttpRequest({
      method: 'GET',
      route: '/api/v1/employees/:id',
      statusCode: 404,
      durationSeconds: 0.003,
    });

    service.startHttpRequest();
    service.finishHttpRequest({
      method: 'POST',
      route: '/api/v1/orders',
      statusCode: 500,
      durationSeconds: 0.25,
    });

    const metrics = await service.getMetrics();

    expect(metrics).toMatch(
      /http_requests_total\{method="GET",route="\/health",status_code="200"\} 1/,
    );
    expect(metrics).toContain('http_requests_in_flight 0');
    expect(metrics).toContain('http_request_duration_seconds_bucket');
    expect(metrics).toMatch(
      /http_request_errors_total\{[^}]*error_type="4xx"[^}]*\} 1/,
    );
    expect(metrics).toMatch(
      /http_request_errors_total\{[^}]*error_type="5xx"[^}]*\} 1/,
    );
  });
});
