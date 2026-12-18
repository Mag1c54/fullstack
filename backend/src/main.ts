import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule, ObserveInstrument } from './app.module.js';
import { configureApp } from './bootstrap.js';
import { StructuredLogger } from './logging/structured-logger.service.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    instrument: ObserveInstrument,
  });

  const structuredLogger = app.get(StructuredLogger);
  app.useLogger(structuredLogger);

  const configService = app.get(ConfigService);
  await configureApp(app, configService);

  const port = configService.getOrThrow<number>('app.port');
  await app.listen(port);

  const logger = new Logger('Bootstrap');
  logger.log(
    JSON.stringify({
      event: 'app.started',
      port,
      docs: `http://localhost:${port}/${configService.getOrThrow<string>('app.apiDocsPath')}`,
      apiV1: `http://localhost:${port}/api/v1`,
      apiV2: `http://localhost:${port}/api/v2`,
      metrics: `http://localhost:${port}/metrics`,
    }),
  );
}

await bootstrap();
