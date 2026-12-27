import type { Server } from 'node:http';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { configureApp } from '@app/common/bootstrap/configure-app.js';
import { StructuredLogger } from '@app/common/logging/structured-logger.service.js';
import { ApiGatewayModule } from './app.module.js';
import { ObserveInstrument } from './observe.js';
import { SocketIoProxyService } from './socket/socket-io-proxy.service.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(ApiGatewayModule, {
    bufferLogs: true,
    rawBody: true,
    instrument: ObserveInstrument,
  });
  const logger = new Logger('ApiGateway');
  app.useLogger(app.get(StructuredLogger));

  const configService = app.get(ConfigService);
  await configureApp(app, configService, {
    globalPrefix: null,
    versioning: false,
    swagger: false,
    trustProxy: false,
  });
  app.enableShutdownHooks();

  const port = configService.getOrThrow<number>('ports.gateway');
  await app.listen(port);

  const httpServer = app.getHttpServer() as Server;
  const socketIoProxy = app.get(SocketIoProxyService);
  httpServer.on('upgrade', (request, socket, head) => {
    const path = (request.url ?? '').split('?')[0];
    if (path === '/socket.io' || path.startsWith('/socket.io/')) {
      socketIoProxy.ws(request, socket, head);
      return;
    }
    socket.destroy();
  });

  logger.log(
    JSON.stringify({
      event: 'service.started',
      service: 'api-gateway',
      port,
      docs: `http://localhost:${port}/${configService.getOrThrow<string>('app.apiDocsPath')}`,
    }),
  );
}

await bootstrap();
