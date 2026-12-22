import {
  Module,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TerminusModule } from '@nestjs/terminus';
import { applyCommonMiddleware } from '@app/common/bootstrap/configure-middleware.js';
import { configuration } from '@app/common/config/configuration.js';
import { validateEnvironment } from '@app/common/config/env.validation.js';
import { KafkaModule } from '@app/common/kafka/kafka.module.js';
import { LoggingModule } from '@app/common/logging/logging.module.js';
import { MetricsModule } from '@app/common/metrics/metrics.module.js';
import { RedisModule } from '@app/common/redis/redis.module.js';
import { HealthController } from './health/health.controller.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { ObserveModule } from './observe.js';

@Module({
  imports: [
    ObserveModule.forRoot({
      serviceId: 'notification-service',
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
    KafkaModule,
    RedisModule,
    NotificationsModule,
  ],
  controllers: [HealthController],
})
export class NotificationAppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    applyCommonMiddleware(consumer);
  }
}
