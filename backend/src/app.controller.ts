import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { Public } from './common/decorators/public.decorator.js';
import { AppService } from './app.service.js';

@ApiTags('System')
@Controller({ version: VERSION_NEUTRAL })
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'API information and available versions' })
  @ApiOkResponse({ description: 'Service metadata' })
  getInfo() {
    return this.appService.getInfo();
  }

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
  getHealth() {
    return this.appService.getHealth();
  }
}
