import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '@app/common/common/decorators/public.decorator.js';

@SkipThrottle()
@ApiTags('System')
@Controller({ version: VERSION_NEUTRAL })
export class AppController {
  constructor(private readonly configService: ConfigService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'API Gateway information and available versions' })
  @ApiOkResponse({ description: 'Gateway metadata' })
  getInfo() {
    return {
      name: this.configService.getOrThrow<string>('app.name'),
      version: '1.0.0',
      documentation: '/api/docs',
      health: '/health',
      metrics: '/metrics',
      versions: ['v1', 'v2'],
      services: {
        auth: this.configService.getOrThrow<string>('services.authUrl'),
        employee: this.configService.getOrThrow<string>('services.employeeUrl'),
        task: this.configService.getOrThrow<string>('services.taskUrl'),
        notification: this.configService.getOrThrow<string>(
          'services.notificationUrl',
        ),
        report: this.configService.getOrThrow<string>('services.reportUrl'),
      },
    };
  }
}
