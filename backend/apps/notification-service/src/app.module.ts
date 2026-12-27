import {
  Module,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { TerminusModule } from '@nestjs/terminus';
import { TypeOrmModule } from '@nestjs/typeorm';
import { applyCommonMiddleware } from '@app/common/bootstrap/configure-middleware.js';
import { configuration } from '@app/common/config/configuration.js';
import { validateEnvironment } from '@app/common/config/env.validation.js';
import { createTypeOrmOptions } from '@app/common/database/typeorm-options.js';
import { KafkaModule } from '@app/common/kafka/kafka.module.js';
import { LoggingModule } from '@app/common/logging/logging.module.js';
import { MetricsModule } from '@app/common/metrics/metrics.module.js';
import { RedisModule } from '@app/common/redis/redis.module.js';
import { EmailModule } from './email/email.module.js';
import { CampaignScheduler } from './email/campaign.scheduler.js';
import { HealthController } from './health/health.controller.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { SmsModule } from './sms/sms.module.js';
import { WebhooksModule } from './webhooks/webhooks.module.js';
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
      validate: validateEnvironment,
      envFilePath: ['.env'],
    }),
    LoggingModule,
    MetricsModule,
    ScheduleModule.forRoot(),
    TerminusModule,
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        createTypeOrmOptions(configService, 'notification'),
    }),
    KafkaModule,
    RedisModule,
    NotificationsModule,
    EmailModule,
    SmsModule,
    WebhooksModule,
  ],
  controllers: [HealthController],
  providers: [CampaignScheduler],
})
export class NotificationAppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    applyCommonMiddleware(consumer);
  }
}
