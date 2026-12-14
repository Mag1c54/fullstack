import type { INestApplication } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function setupSwagger(app: INestApplication, configService: ConfigService): void {
  const docsPath = configService.getOrThrow<string>('app.apiDocsPath');

  const config = new DocumentBuilder()
    .setTitle('Fullstack API')
    .setDescription(
      [
        'NestJS + PostgreSQL API with JWT authentication, role-based access, versioned routes,',
        'pagination, filtering, sorting, search, transactions, structured errors and audit logs.',
        '',
        'Version 1 lives under `/api/v1`, version 2 under `/api/v2`.',
        'Seeded users: admin@example.com / Admin123!, manager@example.com / Manager123!, user@example.com / User123!.',
      ].join('\n'),
    )
    .setVersion('1.0.0')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'JWT access token' },
      'bearer',
    )
    .addTag('System', 'Service metadata and health')
    .addTag('Authentication', 'Registration, login and current user')
    .addTag('Users', 'User management and role administration')
    .addTag('Products v1', 'Product catalogue, original response shape')
    .addTag('Products v2', 'Product catalogue, v2 response shape')
    .addTag('Orders', 'Order creation, listing and status transitions')
    .addTag('Audit logs', 'Important persisted system events')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup(docsPath, app, document, {
    jsonDocumentUrl: `${docsPath}-json`,
    swaggerOptions: { persistAuthorization: true, displayRequestDuration: true },
  });
}
