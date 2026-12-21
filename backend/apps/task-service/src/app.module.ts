import { Module, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { TerminusModule } from '@nestjs/terminus';
import { TypeOrmModule } from '@nestjs/typeorm';
import { applyCommonMiddleware } from '@app/common/bootstrap/configure-middleware.js';
import { JwtAuthGuard } from '@app/common/common/guards/jwt-auth.guard.js';
import { RolesGuard } from '@app/common/common/guards/roles.guard.js';
import { configuration } from '@app/common/config/configuration.js';
import { validateEnvironment } from '@app/common/config/env.validation.js';
import { createTypeOrmOptions } from '@app/common/database/typeorm-options.js';
import { KafkaModule } from '@app/common/kafka/kafka.module.js';
import { LoggingModule } from '@app/common/logging/logging.module.js';
import { MetricsModule } from '@app/common/metrics/metrics.module.js';
import { OutboxEvent } from '@app/common/outbox/outbox-event.entity.js';
import { OutboxModule } from '@app/common/outbox/outbox.module.js';
import { RedisModule } from '@app/common/redis/redis.module.js';
import { EmployeeGrpcModule } from './grpc/employee-grpc.module.js';
import { HealthController } from './health/health.controller.js';
import { Task } from './tasks/task.entity.js';
import { TasksModule } from './tasks/tasks.module.js';
import { ObserveModule } from './observe.js';

@Module({
  imports: [
    ObserveModule.forRoot({
      serviceId: 'task-service',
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
    TerminusModule,
    KafkaModule,
    OutboxModule,
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        createTypeOrmOptions(configService, 'task'),
    }),
    TypeOrmModule.forFeature([Task, OutboxEvent]),
    RedisModule,
    EmployeeGrpcModule,
    TasksModule,
  ],
  controllers: [HealthController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class TaskAppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    applyCommonMiddleware(consumer);
  }
}
