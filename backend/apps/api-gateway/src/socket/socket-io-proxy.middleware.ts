import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { SocketIoProxyService } from './socket-io-proxy.service.js';

@Injectable()
export class SocketIoProxyMiddleware implements NestMiddleware {
  constructor(private readonly socketIoProxy: SocketIoProxyService) {}

  use(request: Request, response: Response, next: NextFunction): void {
    const path = request.path || request.url.split('?')[0];
    if (path === '/socket.io' || path.startsWith('/socket.io/')) {
      this.socketIoProxy.web(request, response);
      return;
    }
    next();
  }
}
