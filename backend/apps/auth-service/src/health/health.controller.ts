import {
  Controller,
  Get,
  ServiceUnavailableException,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { HealthCheckService, HealthIndicatorService } from '@nestjs/terminus';
import { DataSource } from 'typeorm';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import { evaluateServiceHealth } from '@app/common/health/service-health.js';
import { RedisService } from '@app/common/redis/redis.service.js';
import { StorageService } from '@app/common/storage/storage.service.js';

@ApiTags('System')
@Controller({ version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    private readonly healthCheckService: HealthCheckService,
    private readonly healthIndicatorService: HealthIndicatorService,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
    private readonly redisService: RedisService,
    private readonly storageService: StorageService,
  ) {}

  @Public()
  @Get('health')
  @ApiOperation({ summary: 'Liveness and dependency health check (DB, Redis, S3)' })
  @ApiOkResponse({
    description: 'Service and dependencies are healthy',
    schema: {
      example: {
        status: 'ok',
        database: 'up',
        redis: 'up',
        s3: 'up',
        uptimeSeconds: 42,
        timestamp: '2026-01-01T10:00:00.000Z',
      },
    },
  })
  @ApiServiceUnavailableResponse({ description: 'One or more dependencies are unavailable' })
  async getHealth() {
    const result = await evaluateServiceHealth(
      this.healthCheckService,
      this.healthIndicatorService,
      [
        {
          key: 'database',
          probe: async () => {
            await this.dataSource.query('SELECT 1');
            return 'up';
          },
        },
        {
          key: 'redis',
          probe: async () => {
            const pong = await this.redisService.ping();
            return pong?.toUpperCase() === 'PONG' ? 'up' : 'down';
          },
        },
        {
          key: 's3',
          probe: async () => {
            const health = await this.storageService.checkHealth();
            return health.status;
          },
        },
      ],
    );

    const s3 = result.values.s3;
    const payload = {
      status: result.healthy ? result.status : 'degraded',
      message: result.healthy
        ? 'Service is healthy'
        : 'One or more dependencies are unavailable',
      database: result.values.database,
      redis: result.values.redis,
      s3,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };

    if (!result.healthy) {
      throw new ServiceUnavailableException(payload);
    }

    return payload;
  }
}

@ApiTags('System')
@Controller({ path: 'health', version: '1' })
export class RedisHealthController {
  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Get('redis')
  @ApiOperation({ summary: 'Redis dev health check (PING -> PONG); only outside production' })
  @ApiOkResponse({ description: 'Redis is reachable', schema: { example: { redis: 'ok' } } })
  async redis() {
    if (this.configService.get<string>('app.nodeEnv') === 'production') {
      throw new ServiceUnavailableException({ redis: 'disabled' });
    }
    const pong = await this.redisService.ping();
    return { redis: pong?.toUpperCase() === 'PONG' ? 'ok' : 'error' };
  }
}
