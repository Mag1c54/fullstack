import {
  Controller,
  Get,
  ServiceUnavailableException,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { HealthCheckService, HealthIndicatorService } from '@nestjs/terminus';
import { DataSource } from 'typeorm';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import { evaluateServiceHealth } from '@app/common/health/service-health.js';
import { RedisService } from '@app/common/redis/redis.service.js';
import { ReportStorageService } from '../reports/report-storage.service.js';

@ApiTags('System')
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    private readonly healthCheckService: HealthCheckService,
    private readonly healthIndicatorService: HealthIndicatorService,
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly dataSource: DataSource,
    private readonly reportStorage: ReportStorageService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Liveness and dependency health check (DB, Redis, storage)',
  })
  @ApiOkResponse({ description: 'Service and dependencies are healthy' })
  @ApiServiceUnavailableResponse({
    description: 'One or more dependencies are unavailable',
  })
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
          key: 'storage',
          probe: async () => {
            const storageHealth = await this.reportStorage.checkHealth();
            return storageHealth;
          },
        },
      ],
    );

    const payload = {
      status: result.healthy ? result.status : 'degraded',
      message: result.healthy
        ? 'Service is healthy'
        : 'One or more dependencies are unavailable',
      database: result.values.database,
      redis: result.values.redis,
      storage: result.values.storage,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };

    if (!result.healthy) {
      throw new ServiceUnavailableException(payload);
    }

    return payload;
  }
}
