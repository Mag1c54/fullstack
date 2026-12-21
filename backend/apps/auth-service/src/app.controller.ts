import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '@app/common/common/decorators/public.decorator.js';

@ApiTags('System')
@Controller({ version: VERSION_NEUTRAL })
export class AppController {
  constructor(private readonly configService: ConfigService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'API information and available versions' })
  @ApiOkResponse({ description: 'Service metadata' })
  getInfo() {
    return {
      name: this.configService.getOrThrow<string>('app.name'),
      version: '1.0.0',
      documentation: '/api/docs',
      health: '/health',
      versions: ['v1', 'v2'],
    };
  }
}
