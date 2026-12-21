import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AuthAppModule } from '../../app.module.js';
import { SeedService } from './seed.service.js';

const logger = new Logger('SeedRunner');

async function run(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AuthAppModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const seedService = app.get(SeedService);
    const result = await seedService.run();
    logger.log(
      `Seed finished: ${result.users} users, ${result.products} products, ${result.orders} demo orders`,
    );
  } finally {
    await app.close();
  }
}

await run();

