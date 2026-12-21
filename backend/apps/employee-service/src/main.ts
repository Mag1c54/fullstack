import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { Transport } from '@nestjs/microservices';
import { configureApp } from '@app/common/bootstrap/configure-app.js';
import { StructuredLogger } from '@app/common/logging/structured-logger.service.js';
import { EmployeeAppModule } from './app.module.js';
import { ObserveInstrument } from './observe.js';

function resolveProtoPath(): string {
  const explicit = process.env.EMPLOYEE_GRPC_PROTO_PATH;
  if (explicit && existsSync(explicit)) {
    return explicit;
  }

  const relative = 'libs/contracts/grpc/employee/employee.proto';
  const candidates: string[] = [resolve(process.cwd(), relative)];

  let current = dirname(fileURLToPath(import.meta.url));
  for (let depth = 0; depth < 10; depth += 1) {
    candidates.push(resolve(current, relative));
    const parent = dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }

  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    throw new Error(
      `Unable to locate employee.proto (set EMPLOYEE_GRPC_PROTO_PATH). Checked: ${candidates.join(', ')}`,
    );
  }
  return found;
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(EmployeeAppModule, {
    bufferLogs: true,
    instrument: ObserveInstrument,
  });
  const logger = new Logger('EmployeeService');
  app.useLogger(app.get(StructuredLogger));

  const configService = app.get(ConfigService);
  await configureApp(app, configService, { swagger: true });

  app.connectMicroservice(
    {
      transport: Transport.GRPC,
      options: {
        package: 'employee',
        protoPath: resolveProtoPath(),
        url: `0.0.0.0:${configService.getOrThrow<number>('ports.employeeGrpc')}`,
        loader: {
          keepCase: false,
          longs: Number,
          enums: String,
          defaults: true,
          oneofs: true,
        },
      },
    },
    { inheritAppConfig: false },
  );

  await app.startAllMicroservices();
  app.enableShutdownHooks();

  const port = configService.getOrThrow<number>('ports.employee');
  await app.listen(port);

  logger.log(
    JSON.stringify({
      event: 'service.started',
      service: 'employee-service',
      port,
      grpcPort: configService.getOrThrow<number>('ports.employeeGrpc'),
      docs: `http://localhost:${port}/${configService.getOrThrow<string>('app.apiDocsPath')}`,
    }),
  );
}

await bootstrap();
