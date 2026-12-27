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
import { KafkaService } from '@app/common/kafka/kafka.module.js';
import { RedisService } from '@app/common/redis/redis.service.js';

@ApiTags('System')
@Controller({ version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    private readonly healthCheckService: HealthCheckService,
    private readonly healthIndicatorService: HealthIndicatorService,
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly kafkaService: KafkaService,
    private readonly dataSource: DataSource,
  ) {}

  @Public()
  @Get('health')
  @ApiOperation({
    summary: 'Liveness and dependency health check (Redis, Kafka)',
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
          key: 'kafka',
          probe: async () => {
            if (!this.kafkaService.isEnabled()) {
              return 'not_configured';
            }
            return (await this.kafkaService.ping()) ? 'up' : 'down';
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
      kafka: result.values.kafka,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };

    if (!result.healthy) {
      throw new ServiceUnavailableException(payload);
    }

    return payload;
  }
}
