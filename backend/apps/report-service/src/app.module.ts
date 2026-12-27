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
import { LoggingModule } from '@app/common/logging/logging.module.js';
import { MetricsModule } from '@app/common/metrics/metrics.module.js';
import { RedisModule } from '@app/common/redis/redis.module.js';
import { HealthController } from './health/health.controller.js';
import { ObserveModule } from './observe.js';
import { ReportsModule } from './reports/reports.module.js';

@Module({
  imports: [
    ObserveModule.forRoot({
      serviceId: 'report-service',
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
        createTypeOrmOptions(configService, 'report'),
    }),
    RedisModule,
    ReportsModule,
  ],
  controllers: [HealthController],
})
export class ReportAppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    applyCommonMiddleware(consumer);
  }
}
