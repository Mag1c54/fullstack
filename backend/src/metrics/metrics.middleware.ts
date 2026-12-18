import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { MetricsService } from './metrics.service.js';

type RequestWithRoute = Request & {
  route?: {
    path?: unknown;
  };
};

export function getHttpRouteLabel(request: RequestWithRoute): string {
  const routePath = request.route?.path;
  return typeof routePath === 'string' && routePath.length > 0
    ? routePath
    : 'unmatched';
}

@Injectable()
export class MetricsMiddleware implements NestMiddleware {
  constructor(private readonly metricsService: MetricsService) {}

  use(request: RequestWithRoute, response: Response, next: NextFunction): void {
    if (request.path === '/metrics') {
      next();
      return;
    }

    const startedAt = process.hrtime.bigint();
    this.metricsService.startHttpRequest();

    let observed = false;
    const observe = (statusCode: number): void => {
      if (observed) {
        return;
      }
      observed = true;

      const durationSeconds =
        Number(process.hrtime.bigint() - startedAt) / 1_000_000_000;

      this.metricsService.finishHttpRequest({
        method: request.method,
        route: getHttpRouteLabel(request),
        statusCode,
        durationSeconds,
      });
    };

    response.once('finish', () => observe(response.statusCode));
    response.once('close', () => {
      if (!response.writableEnded) {
        observe(response.headersSent ? response.statusCode : 499);
      }
    });

    next();
  }
}
