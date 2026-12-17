import type { INestApplication } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function setupSwagger(
  app: INestApplication,
  configService: ConfigService,
): void {
  const docsPath = configService.getOrThrow<string>('app.apiDocsPath');

  const config = new DocumentBuilder()
    .setTitle('Fullstack API')
    .setDescription(
      [
        'NestJS + PostgreSQL API with JWT authentication, role-based access, versioned routes,',
        'pagination, filtering, sorting, search, transactions, structured errors and audit logs.',
        '',
        'Redis is used for caching, refresh tokens, rate limiting, temporary reset codes and BullMQ jobs.',
        'S3-compatible object storage is used for employee images (file keys stored in PostgreSQL).',
        '',
        'Version 1 lives under `/api/v1`, version 2 under `/api/v2`.',
        'Seeded users: admin@example.com / Admin123!, manager@example.com / Manager123!, user@example.com / User123!.',
      ].join('\n'),
    )
    .setVersion('1.0.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'JWT access token',
      },
      'bearer',
    )
    .addTag('System', 'Service metadata and health')
    .addTag(
      'Authentication',
      'Registration, login, refresh/logout and password reset',
    )
    .addTag('Users', 'User management and role administration')
    .addTag('Employees', 'Employees with Redis cache and S3 image uploads')
    .addTag('Departments', 'Departments with Redis cache')
    .addTag('Tasks', 'Tasks with BullMQ jobs and Pub/Sub events')
    .addTag('Chat', 'Persisted real-time chat messages and Socket.IO events')
    .addTag('Products v1', 'Product catalogue, original response shape')
    .addTag('Products v2', 'Product catalogue, v2 response shape')
    .addTag('Orders', 'Order creation, listing and status transitions')
    .addTag('Audit logs', 'Important persisted system events')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup(docsPath, app, document, {
    jsonDocumentUrl: `${docsPath}-json`,
    swaggerOptions: {
      persistAuthorization: true,
      displayRequestDuration: true,
    },
  });
}
