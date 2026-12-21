import { Global, Inject, Logger, Module, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { REDIS_CLIENT } from './redis.constants.js';
import { RedisService } from './redis.service.js';

@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const logger = new Logger('Redis');
        const client = new Redis({
          host: configService.getOrThrow<string>('redis.host'),
          port: configService.getOrThrow<number>('redis.port'),
          password: configService.get<string>('redis.password') || undefined,
          db: configService.get<number>('redis.db') ?? 0,
          lazyConnect: false,
          maxRetriesPerRequest: null,
          enableReadyCheck: true,
        });

        client.on('connect', () => logger.log('Redis connecting...'));
        client.on('ready', () => logger.log('Redis ready'));
        client.on('error', (error) => logger.error(`Redis error: ${error.message}`));
        client.on('close', () => logger.warn('Redis connection closed'));

        return client;
      },
    },
    {
      provide: RedisService,
      inject: [REDIS_CLIENT],
      useFactory: (client: Redis) => new RedisService(client),
    },
  ],
  exports: [REDIS_CLIENT, RedisService],
})
export class RedisModule implements OnApplicationShutdown {
  private readonly logger = new Logger('Redis');

  constructor(@Inject(REDIS_CLIENT) private readonly client: Redis) {}

  async onApplicationShutdown(): Promise<void> {
    try {
      await this.client.quit();
    } catch (error) {
      this.logger.warn(
        `Redis quit failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      this.client.disconnect();
    }
  }
}
