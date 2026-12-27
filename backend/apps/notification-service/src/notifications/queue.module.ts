import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import {
  EMAIL_QUEUE,
  NOTIFICATIONS_QUEUE,
  SMS_QUEUE,
  WEBHOOKS_QUEUE,
} from '@app/common/redis/redis.constants.js';

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        connection: {
          host: configService.getOrThrow<string>('redis.host'),
          port: configService.getOrThrow<number>('redis.port'),
          password: configService.get<string>('redis.password') || undefined,
          db: configService.get<number>('redis.db') ?? 0,
          maxRetriesPerRequest: null,
        },
      }),
    }),
    BullModule.registerQueue(
      { name: NOTIFICATIONS_QUEUE },
      { name: EMAIL_QUEUE },
      { name: SMS_QUEUE },
      { name: WEBHOOKS_QUEUE },
    ),
  ],
  exports: [BullModule],
})
export class QueueModule {}
