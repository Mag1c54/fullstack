import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { randomUUID } from 'node:crypto';
import httpProxy from 'http-proxy';
import { getTraceId } from '@app/common/tracing/trace-context.js';

@Injectable()
export class SocketIoProxyService {
  private readonly logger = new Logger('SocketIoProxy');
  private readonly proxy: ReturnType<typeof httpProxy.createProxyServer>;

  constructor(configService: ConfigService) {
    const target = configService.getOrThrow<string>('services.authUrl');
    this.proxy = httpProxy.createProxyServer({
      target,
      ws: true,
      changeOrigin: true,
      xfwd: true,
      secure: false,
    });

    const onProxyError = (
      error: Error,
      _request: IncomingMessage,
      targetOrSocket: ServerResponse | import('node:net').Socket,
    ): void => {
      this.logger.error(
        JSON.stringify({
          event: 'socket.proxy.error',
          error: error.message,
        }),
      );

      const target =
        targetOrSocket && typeof targetOrSocket === 'object' ? targetOrSocket : null;
      if (!target) {
        return;
      }
      if ('writeHead' in target) {
        const response = target as ServerResponse;
        if (!response.headersSent) {
          response.writeHead(502, { 'Content-Type': 'application/json' });
          response.end(
            JSON.stringify({
              statusCode: 502,
              error: 'Bad Gateway',
              message: 'Chat service is unavailable',
            }),
          );
        } else {
          response.destroy();
        }
      } else if ('destroy' in target) {
        (target as Duplex).destroy();
      }
    };
    (this.proxy as unknown as import('node:events').EventEmitter).on(
      'error',
      onProxyError,
    );
  }

  web(request: IncomingMessage, response: ServerResponse): void {
    this.sanitizeHeaders(request);
    this.proxy.web(request, response);
  }

  ws(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    this.sanitizeHeaders(request);
    this.proxy.ws(request, socket, head);
  }

  private sanitizeHeaders(request: IncomingMessage): void {
    const headers = request.headers;
    for (const key of Object.keys(headers)) {
      const lower = key.toLowerCase();
      if (
        lower === 'x-internal-token' ||
        lower === 'x-user-id' ||
        lower === 'x-user-role' ||
        lower === 'x-user-email' ||
        lower === 'x-user-name'
      ) {
        delete headers[key];
      }
    }
    if (!headers['x-trace-id']) {
      const traceId = getTraceId() ?? randomUUID();
      headers['x-trace-id'] = traceId;
      headers['x-request-id'] = traceId;
    }
  }
}
