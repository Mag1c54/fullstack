import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AuthAppModule } from './app.module.js';
import { ObserveInstrument } from './observe.js';
import { configureApp } from '@app/common/bootstrap/configure-app.js';
import { StructuredLogger } from '@app/common/logging/structured-logger.service.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AuthAppModule, {
    bufferLogs: true,
    rawBody: true,
    instrument: ObserveInstrument,
  });
  const logger = new Logger('AuthService');
  app.useLogger(app.get(StructuredLogger));

  const configService = app.get(ConfigService);
  await configureApp(app, configService, { websockets: true, swagger: true });
  app.enableShutdownHooks();

  const port = configService.getOrThrow<number>('ports.auth');
  await app.listen(port);

  logger.log(
    JSON.stringify({
      event: 'service.started',
      service: 'auth-service',
      port,
      docs: `http://localhost:${port}/${configService.getOrThrow<string>('app.apiDocsPath')}`,
      metrics: `http://localhost:${port}/metrics`,
    }),
  );
}

await bootstrap();
