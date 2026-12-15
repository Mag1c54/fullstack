import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { RedisService } from './redis/redis.service.js';
import { StorageService } from './storage/storage.service.js';

describe('AppController', () => {
  let appController: AppController;
  const dataSource = { query: vi.fn().mockResolvedValue([{ '?column?': 1 }]) };
  const redisService = { ping: vi.fn().mockResolvedValue('PONG') };
  const storageService = { checkHealth: vi.fn().mockResolvedValue({ status: 'up' }) };

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: vi.fn((key: string) => (key === 'app.name' ? 'Test API' : undefined)),
          },
        },
        { provide: DataSource, useValue: dataSource },
        { provide: RedisService, useValue: redisService },
        { provide: StorageService, useValue: storageService },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('returns service metadata', () => {
    expect(appController.getInfo()).toMatchObject({
      name: 'Test API',
      documentation: '/api/docs',
      versions: ['v1', 'v2'],
    });
  });

  it('reports healthy when dependencies respond', async () => {
    await expect(appController.getHealth()).resolves.toMatchObject({
      status: 'ok',
      database: 'up',
      redis: 'up',
      s3: 'up',
    });
  });
});
