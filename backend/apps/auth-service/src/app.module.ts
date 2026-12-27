import {
  Module,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TerminusModule } from '@nestjs/terminus';
import { AuthModule } from './auth/auth.module.js';
import { AuditModule } from './audit/audit.module.js';
import { ChatModule } from './chat/chat.module.js';
import { configuration } from '@app/common/config/configuration.js';
import { validateEnvironment } from '@app/common/config/env.validation.js';
import { createTypeOrmOptions } from '@app/common/database/typeorm-options.js';
import { applyCommonMiddleware } from '@app/common/bootstrap/configure-middleware.js';
import { LoggingModule } from '@app/common/logging/logging.module.js';
import { MetricsModule } from '@app/common/metrics/metrics.module.js';
import { RedisModule } from '@app/common/redis/redis.module.js';
import { StorageModule } from '@app/common/storage/storage.module.js';
import { SeedModule } from './database/seeds/seed.module.js';
import { AppController } from './app.controller.js';
import {
  HealthController,
  RedisHealthController,
} from './health/health.controller.js';
import { OrderItem } from './orders/order-item.entity.js';
import { Order } from './orders/order.entity.js';
import { OrdersModule } from './orders/orders.module.js';
import { Product } from './products/product.entity.js';
import { ProductsModule } from './products/products.module.js';
import { User } from './users/user.entity.js';
import { UsersModule } from './users/users.module.js';
import { ObserveModule } from './observe.js';

@Module({
  imports: [
    ObserveModule.forRoot({
      serviceId: 'auth-service',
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
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        createTypeOrmOptions(configService, 'auth'),
    }),
    TypeOrmModule.forFeature([User, Product, Order, OrderItem]),
    // Feature entities (MFA, OAuth accounts, payments) are registered in their modules.

    RedisModule,
    StorageModule,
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
    AuditModule,
    UsersModule,
    AuthModule,
    ProductsModule,
    OrdersModule,
    ChatModule,
    SeedModule,
  ],
  controllers: [AppController, HealthController, RedisHealthController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AuthAppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    applyCommonMiddleware(consumer);
  }
}
