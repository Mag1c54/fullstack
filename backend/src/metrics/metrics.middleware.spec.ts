import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import type { NextFunction, Response } from 'express';
import { MetricsMiddleware, getHttpRouteLabel } from './metrics.middleware.js';

interface MockResponse extends EventEmitter {
  statusCode: number;
  headersSent: boolean;
  writableEnded: boolean;
}

function createResponse(overrides: Partial<MockResponse> = {}): MockResponse {
  return Object.assign(new EventEmitter(), {
    statusCode: 200,
    headersSent: true,
    writableEnded: true,
    ...overrides,
  });
}

function createRequest(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    method: 'GET',
    path: '/health',
    route: { path: '/health' },
    ...overrides,
  };
}

describe('MetricsMiddleware', () => {
  it('observes completed requests with the matched route and status code', () => {
    const metricsService = {
      startHttpRequest: vi.fn(),
      finishHttpRequest: vi.fn(),
    };
    const middleware = new MetricsMiddleware(metricsService as never);
    const next = vi.fn() as unknown as NextFunction;
    const request = createRequest();
    const response = createResponse({ statusCode: 201 });

    middleware.use(request as never, response as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(metricsService.startHttpRequest).toHaveBeenCalledTimes(1);

    response.emit('finish');
    response.emit('close');

    expect(metricsService.finishHttpRequest).toHaveBeenCalledTimes(1);
    expect(metricsService.finishHttpRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'GET',
        route: '/health',
        statusCode: 201,
      }),
    );
    const observation = metricsService.finishHttpRequest.mock.calls[0]?.[0] as {
      durationSeconds: number;
    };
    expect(observation.durationSeconds).toBeGreaterThanOrEqual(0);
  });

  it('uses the unmatched label for unknown routes and reports 4xx/5xx errors', () => {
    const metricsService = {
      startHttpRequest: vi.fn(),
      finishHttpRequest: vi.fn(),
    };
    const middleware = new MetricsMiddleware(metricsService as never);
    const next = vi.fn() as unknown as NextFunction;
    const request = createRequest({
      method: 'GET',
      path: '/api/v1/missing',
      route: undefined,
    });
    const response = createResponse({ statusCode: 404 });

    middleware.use(request as never, response as unknown as Response, next);
    response.emit('finish');

    expect(metricsService.finishHttpRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'GET',
        route: 'unmatched',
        statusCode: 404,
      }),
    );
    expect(getHttpRouteLabel(request as never)).toBe('unmatched');
  });

  it('skips the Prometheus scrape endpoint itself', () => {
    const metricsService = {
      startHttpRequest: vi.fn(),
      finishHttpRequest: vi.fn(),
    };
    const middleware = new MetricsMiddleware(metricsService as never);
    const next = vi.fn() as unknown as NextFunction;
    const request = createRequest({
      path: '/metrics',
      route: { path: '/metrics' },
    });
    const response = createResponse();

    middleware.use(request as never, response as unknown as Response, next);
    response.emit('finish');

    expect(next).toHaveBeenCalledTimes(1);
    expect(metricsService.startHttpRequest).not.toHaveBeenCalled();
    expect(metricsService.finishHttpRequest).not.toHaveBeenCalled();
  });

  it('records aborted requests as closed connections', () => {
    const metricsService = {
      startHttpRequest: vi.fn(),
      finishHttpRequest: vi.fn(),
    };
    const middleware = new MetricsMiddleware(metricsService as never);
    const next = vi.fn() as unknown as NextFunction;
    const request = createRequest();
    const response = createResponse({
      headersSent: false,
      writableEnded: false,
    });

    middleware.use(request as never, response as unknown as Response, next);
    response.emit('close');

    expect(metricsService.finishHttpRequest).toHaveBeenCalledWith(
      expect.objectContaining({ route: '/health', statusCode: 499 }),
    );
  });
});
