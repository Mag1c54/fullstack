import {
  BadRequestException,
  ClassSerializerInterceptor,
  INestApplication,
  ValidationError,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import helmet from 'helmet';
import { ConfiguredSocketIoAdapter } from '../common/adapters/socket-io.adapter.js';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter.js';
import { buildCorsPolicy } from '../common/security/cors.js';
import { setupSwagger } from '../config/swagger.config.js';

export interface ConfigureAppOptions {
  /** Enable Socket.IO WebSocket adapter (auth-service only). */
  websockets?: boolean;
  /** Generate and serve Swagger UI. */
  swagger?: boolean;
  /** Global prefix; pass `null` to disable it (API gateway). */
  globalPrefix?: string | null;
  /** Enable URI versioning (defaults to true for domain services). */
  versioning?: boolean;
  /**
   * Express `trust proxy` setting. Defaults to `app.trustProxy` from config
   * (0 unless TRUST_PROXY is set). The API gateway must keep this disabled.
   */
  trustProxy?: number | boolean;
}

function flattenValidationErrors(
  errors: ValidationError[],
  parent = '',
): string[] {
  const messages: string[] = [];

  for (const error of errors) {
    const path = parent ? `${parent}.${error.property}` : error.property;

    if (error.constraints) {
      for (const message of Object.values(error.constraints)) {
        messages.push(`${path}: ${message}`);
      }
    }

    if (error.children && error.children.length > 0) {
      messages.push(...flattenValidationErrors(error.children, path));
    }
  }

  return messages;
}

export async function configureApp(
  app: INestApplication,
  configService: ConfigService,
  options: ConfigureAppOptions = {},
): Promise<void> {
  const {
    websockets = false,
    swagger = true,
    globalPrefix = 'api',
    versioning = true,
    trustProxy,
  } = options;

  const httpInstance = app.getHttpAdapter().getInstance();
  httpInstance.disable('x-powered-by');
  const resolvedTrustProxy =
    trustProxy ?? configService.get<number>('app.trustProxy') ?? 0;
  httpInstance.set('trust proxy', resolvedTrustProxy);

  const corsOrigins = configService.getOrThrow<string[]>('app.corsOrigins');
  const corsPolicy = buildCorsPolicy(corsOrigins);
  app.use(helmet({ contentSecurityPolicy: false }));
  app.enableCors({
    ...corsPolicy,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Request-Id',
      'X-Trace-Id',
      'Idempotency-Key',
    ],
    exposedHeaders: ['X-Request-Id', 'X-Trace-Id', 'Content-Disposition'],
  });

  if (websockets) {
    app.useWebSocketAdapter(new ConfiguredSocketIoAdapter(app, corsOrigins));
  }

  if (globalPrefix) {
    app.setGlobalPrefix(globalPrefix, {
      exclude: ['', 'health', 'metrics', 'api/docs', 'api/docs-json'],
    });
  }

  if (versioning) {
    app.enableVersioning({
      type: VersioningType.URI,
      defaultVersion: '1',
    });
  }

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      stopAtFirstError: false,
      validationError: { target: false, value: false },
      exceptionFactory: (errors: ValidationError[]) =>
        new BadRequestException({
          statusCode: 400,
          error: 'Validation Failed',
          message: flattenValidationErrors(errors),
        }),
    }),
  );

  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

  const nodeEnv = configService.get<string>('app.nodeEnv') ?? 'development';
  if (swagger && nodeEnv !== 'production') {
    setupSwagger(app, configService);
  }
}
