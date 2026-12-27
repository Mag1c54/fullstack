import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { configureApp } from '@app/common/bootstrap/configure-app.js';
import { StructuredLogger } from '@app/common/logging/structured-logger.service.js';
import { NotificationAppModule } from './app.module.js';
import { ObserveInstrument } from './observe.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(NotificationAppModule, {
    bufferLogs: true,
    rawBody: true,
    instrument: ObserveInstrument,
  });
  const logger = new Logger('NotificationService');
  app.useLogger(app.get(StructuredLogger));

  const configService = app.get(ConfigService);
  await configureApp(app, configService, { swagger: true });
  app.enableShutdownHooks();

  const port = configService.getOrThrow<number>('ports.notification');
  await app.listen(port);

  logger.log(
    JSON.stringify({
      event: 'service.started',
      service: 'notification-service',
      port,
      docs: `http://localhost:${port}/${configService.getOrThrow<string>('app.apiDocsPath')}`,
    }),
  );
}

await bootstrap();
