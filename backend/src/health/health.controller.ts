import {
  Controller,
  Get,
  NotFoundException,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { Public } from '../common/decorators/public.decorator.js';
import { RedisService } from '../redis/redis.service.js';

@ApiTags('System')
@Controller({ path: 'health', version: '1' })
export class HealthController {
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
      throw new NotFoundException();
    }

    const pong = await this.redisService.ping();
    return { redis: pong?.toUpperCase() === 'PONG' ? 'ok' : 'error' };
  }
}
