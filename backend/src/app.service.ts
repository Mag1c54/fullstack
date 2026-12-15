import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { RedisService } from './redis/redis.service.js';
import { StorageService } from './storage/storage.service.js';

@Injectable()
export class AppService {
  constructor(
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
    private readonly redisService: RedisService,
    private readonly storageService: StorageService,
  ) {}

  getInfo() {
    return {
      name: this.configService.getOrThrow<string>('app.name'),
      version: '1.0.0',
      documentation: '/api/docs',
      health: '/health',
      versions: ['v1', 'v2'],
    };
  }

  async getHealth() {
    let database: 'up' | 'down' = 'up';
    let redis: 'up' | 'down' = 'up';
    let s3: 'up' | 'down' | 'not_configured' = 'not_configured';
    let s3Reason: string | undefined;

    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      database = 'down';
    }

    try {
      const pong = await this.redisService.ping();
      redis = pong?.toUpperCase() === 'PONG' ? 'up' : 'down';
    } catch {
      redis = 'down';
    }

    try {
      const s3Health = await this.storageService.checkHealth();
      s3 = s3Health.status;
      s3Reason = s3Health.reason;
    } catch (error) {
      s3 = 'down';
      s3Reason = error instanceof Error ? error.message : String(error);
    }

    const healthy = database === 'up' && redis === 'up' && s3 !== 'down';
    const payload = {
      status: healthy ? 'ok' : 'degraded',
      message: healthy ? 'Service is healthy' : 'One or more dependencies are unavailable',
      database,
      redis,
      s3,
      ...(s3Reason ? { s3Reason } : {}),
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };

    if (!healthy) {
      throw new ServiceUnavailableException(payload);
    }

    return payload;
  }
}

