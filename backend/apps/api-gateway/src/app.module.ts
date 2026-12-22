import {
  Module,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { HttpModule } from '@nestjs/axios';
import { TerminusModule } from '@nestjs/terminus';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { applyCommonMiddleware } from '@app/common/bootstrap/configure-middleware.js';
import { configuration } from '@app/common/config/configuration.js';
import { validateEnvironment } from '@app/common/config/env.validation.js';
import { LoggingModule } from '@app/common/logging/logging.module.js';
import { MetricsModule } from '@app/common/metrics/metrics.module.js';
import { AppController } from './app.controller.js';
import { HealthController } from './health/health.controller.js';
import { ProxyController } from './proxy/proxy.controller.js';
import { ProxyService } from './proxy/proxy.service.js';
import { SocketIoProxyMiddleware } from './socket/socket-io-proxy.middleware.js';
import { SocketIoProxyService } from './socket/socket-io-proxy.service.js';
import { ObserveModule } from './observe.js';

@Module({
  imports: [
    ObserveModule.forRoot({
      serviceId: 'api-gateway',
      enabled: process.env.NODE_ENV !== 'test',
    }),
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate: (config) =>
        validateEnvironment(config, { requireDatabase: false }),
      envFilePath: ['.env'],
    }),
    LoggingModule,
    MetricsModule,
    TerminusModule,
    HttpModule.register({ maxRedirects: 0 }),
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => [
        {
          name: 'default',
          ttl: configService.getOrThrow<number>('throttle.ttlMilliseconds'),
          limit: configService.getOrThrow<number>('throttle.limit'),
        },
      ],
    }),
  ],
  controllers: [AppController, HealthController, ProxyController],
  providers: [
    ProxyService,
    SocketIoProxyService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class ApiGatewayModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    applyCommonMiddleware(consumer);
    consumer.apply(SocketIoProxyMiddleware).forRoutes('{*splat}');
  }
}
