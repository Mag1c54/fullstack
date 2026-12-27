import type { ConfigService } from '@nestjs/config';
import type { TypeOrmModuleOptions } from '@nestjs/typeorm';

export type ServiceDatabaseKey =
  'auth' | 'employee' | 'task' | 'notification' | 'report';

const DATABASE_KEY: Record<ServiceDatabaseKey, string> = {
  auth: 'database.authDatabase',
  employee: 'database.employeeDatabase',
  task: 'database.taskDatabase',
  notification: 'database.notificationDatabase',
  report: 'database.reportDatabase',
};

export function createTypeOrmOptions(
  configService: ConfigService,
  service: ServiceDatabaseKey,
): TypeOrmModuleOptions {
  return {
    type: 'postgres',
    host: configService.getOrThrow<string>('database.host'),
    port: configService.getOrThrow<number>('database.port'),
    username: configService.getOrThrow<string>('database.username'),
    password: configService.getOrThrow<string>('database.password'),
    database: configService.getOrThrow<string>(DATABASE_KEY[service]),
    autoLoadEntities: true,
    synchronize: configService.getOrThrow<boolean>('database.synchronize'),
    logging: configService.getOrThrow<boolean>('database.logging'),
    retryAttempts: 5,
    retryDelay: 2_000,
    extra: {
      max: Number(process.env.DB_POOL_MAX ?? 20),
      idleTimeoutMillis: Number(process.env.DB_IDLE_TIMEOUT_MS ?? 30_000),
    },
  };
}
