import type { NextFunction, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { Injectable, NestMiddleware } from '@nestjs/common';
import type { RequestWithContext } from '../common/interfaces/request-with-context.interface.js';
import { runWithTrace } from './trace-context.js';

function firstHeader(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}

/**
 * Establishes a trace id for every request (honouring an incoming x-trace-id
 * from the API Gateway), exposes it through AsyncLocalStorage and echoes it
 * back in response headers.
 */
@Injectable()
export class TraceMiddleware implements NestMiddleware {
  use(request: RequestWithContext, response: Response, next: NextFunction): void {
    const incomingTrace = firstHeader(request.headers['x-trace-id'])?.trim();
    const incomingRequestId = firstHeader(request.headers['x-request-id'])?.trim();
    const traceId = incomingTrace || randomUUID();
    const requestId = incomingRequestId || traceId;

    request.traceId = traceId;
    request.requestId = requestId;
    response.setHeader('x-trace-id', traceId);
    response.setHeader('x-request-id', requestId);

    runWithTrace({ traceId, requestId }, () => next());
  }
}
