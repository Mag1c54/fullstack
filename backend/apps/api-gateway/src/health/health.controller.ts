import {
  Controller,
  Get,
  ServiceUnavailableException,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { HealthCheckService, HealthIndicatorService } from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { firstValueFrom } from 'rxjs';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import { evaluateServiceHealth } from '@app/common/health/service-health.js';

interface ServiceEntry {
  key: 'auth' | 'employee' | 'task' | 'notification' | 'report';
  url: string;
}

@SkipThrottle()
@ApiTags('System')
@Controller({ version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    private readonly healthCheckService: HealthCheckService,
    private readonly healthIndicatorService: HealthIndicatorService,
    private readonly configService: ConfigService,
    private readonly httpService: HttpService,
  ) {}

  @Public()
  @Get('health')
  @ApiOperation({
    summary: 'Aggregate gateway and downstream services health check',
  })
  @ApiOkResponse({
    description: 'Gateway and all downstream services are healthy',
  })
  @ApiServiceUnavailableResponse({
    description: 'One or more services are unavailable',
  })
  async getHealth() {
    const entries: ServiceEntry[] = [
      {
        key: 'auth',
        url: this.configService.getOrThrow<string>('services.authUrl'),
      },
      {
        key: 'employee',
        url: this.configService.getOrThrow<string>('services.employeeUrl'),
      },
      {
        key: 'task',
        url: this.configService.getOrThrow<string>('services.taskUrl'),
      },
      {
        key: 'notification',
        url: this.configService.getOrThrow<string>('services.notificationUrl'),
      },
      {
        key: 'report',
        url: this.configService.getOrThrow<string>('services.reportUrl'),
      },
    ];

    const result = await evaluateServiceHealth(
      this.healthCheckService,
      this.healthIndicatorService,
      entries.map((entry) => ({
        key: entry.key,
        probe: async () => {
          try {
            const response = await firstValueFrom(
              this.httpService.get(`${entry.url.replace(/\/$/, '')}/health`, {
                timeout: 2000,
                validateStatus: () => true,
              }),
            );
            return response.status >= 200 && response.status < 300
              ? 'up'
              : 'down';
          } catch {
            return 'down';
          }
        },
      })),
    );

    const payload = {
      status: result.healthy ? result.status : 'degraded',
      message: result.healthy
        ? 'Gateway and services are healthy'
        : 'One or more services are unavailable',
      services: {
        gateway: 'up',
        auth: result.values.auth,
        employee: result.values.employee,
        task: result.values.task,
        notification: result.values.notification,
        report: result.values.report,
      },
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };

    if (!result.healthy) {
      throw new ServiceUnavailableException(payload);
    }

    return payload;
  }
}
