import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { SocketIoProxyService } from './socket-io-proxy.service.js';

@Injectable()
export class SocketIoProxyMiddleware implements NestMiddleware {
  constructor(private readonly socketIoProxy: SocketIoProxyService) {}

  use(request: Request, response: Response, next: NextFunction): void {
    const originalUrl = request.originalUrl || request.url;
    const path = originalUrl.split('?')[0];
    if (path === '/socket.io' || path.startsWith('/socket.io/')) {
      // Nest mounts wildcard middleware with Express use(), which strips the
      // matched prefix from request.url. Restore the full URL so the gateway
      // forwards /socket.io/... (with query) to auth-service unchanged.
      request.url = originalUrl;
      this.socketIoProxy.web(request, response);
      return;
    }
    next();
  }
}
