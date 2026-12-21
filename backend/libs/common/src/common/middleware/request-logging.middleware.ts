import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import type { RequestWithContext } from '../interfaces/request-with-context.interface.js';
import { getTraceContext } from '../../tracing/trace-context.js';

/**
 * Adds a correlation id to every request, echoes it back in the response and
 * writes one structured access-log line per completed request.
 */
@Injectable()
export class RequestLoggingMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  constructor(private readonly configService: ConfigService) {}

  use(request: RequestWithContext, response: Response, next: NextFunction): void {
    const incomingId = request.headers['x-request-id'];
    request.requestId =
      typeof incomingId === 'string' && incomingId.trim().length > 0
        ? incomingId.trim()
        : request.requestId || randomUUID();
    if (!response.getHeader('x-request-id')) {
      response.setHeader('x-request-id', request.requestId);
    }

    const startedAt = Date.now();
    response.on('finish', () => {
      if (!this.configService.get<boolean>('logging.requests', true)) {
        return;
      }

      const trace = getTraceContext();
      this.logger.log(
        JSON.stringify({
          event: 'http.request',
          requestId: request.requestId,
          traceId: request.traceId ?? trace?.traceId,
          method: request.method,
          path: request.originalUrl,
          statusCode: response.statusCode,
          durationMs: Date.now() - startedAt,
          userId: request.user?.id,
        }),
      );
    });

    next();
  }
}
