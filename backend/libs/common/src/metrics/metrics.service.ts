import { Injectable } from '@nestjs/common';
import {
  Counter,
  Gauge,
  Histogram,
  Registry,
  collectDefaultMetrics,
} from 'prom-client';

export interface HttpRequestObservation {
  method: string;
  route: string;
  statusCode: number;
  durationSeconds: number;
}

@Injectable()
export class MetricsService {
  private readonly registry = new Registry();

  private readonly httpRequestsTotal: Counter<
    'method' | 'route' | 'status_code'
  >;
  private readonly httpRequestDurationSeconds: Histogram<
    'method' | 'route' | 'status_code'
  >;
  private readonly httpRequestErrorsTotal: Counter<
    'method' | 'route' | 'status_code' | 'error_type'
  >;
  private readonly httpRequestsInFlight: Gauge;
  private readonly appUptimeSeconds: Gauge;

  constructor() {
    collectDefaultMetrics({
      register: this.registry,
    });

    this.httpRequestsTotal = new Counter({
      name: 'http_requests_total',
      help: 'Total number of HTTP requests handled by the API',
      labelNames: ['method', 'route', 'status_code'] as const,
      registers: [this.registry],
    });

    this.httpRequestDurationSeconds = new Histogram({
      name: 'http_request_duration_seconds',
      help: 'Duration of HTTP requests in seconds',
      labelNames: ['method', 'route', 'status_code'] as const,
      buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
      registers: [this.registry],
    });

    this.httpRequestErrorsTotal = new Counter({
      name: 'http_request_errors_total',
      help: 'Total number of HTTP requests that finished with 4xx/5xx status codes',
      labelNames: ['method', 'route', 'status_code', 'error_type'] as const,
      registers: [this.registry],
    });

    this.httpRequestsInFlight = new Gauge({
      name: 'http_requests_in_flight',
      help: 'Number of HTTP requests currently being processed',
      registers: [this.registry],
    });

    this.appUptimeSeconds = new Gauge({
      name: 'app_uptime_seconds',
      help: 'Process uptime in seconds',
      registers: [this.registry],
      collect() {
        this.set(process.uptime());
      },
    });
  }

  startHttpRequest(): void {
    this.httpRequestsInFlight.inc();
  }

  finishHttpRequest(observation: HttpRequestObservation): void {
    const { method, route, statusCode, durationSeconds } = observation;
    const labels = {
      method,
      route,
      status_code: String(statusCode),
    };

    this.httpRequestsInFlight.dec();
    this.httpRequestsTotal.inc(labels);
    this.httpRequestDurationSeconds.observe(labels, durationSeconds);

    if (statusCode >= 400) {
      this.httpRequestErrorsTotal.inc({
        ...labels,
        error_type: statusCode >= 500 ? '5xx' : '4xx',
      });
    }
  }

  async getMetrics(): Promise<string> {
    return this.registry.metrics();
  }

  getContentType(): string {
    return this.registry.contentType;
  }
}
