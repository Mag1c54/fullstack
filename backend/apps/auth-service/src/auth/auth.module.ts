import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AuditModule } from '../audit/audit.module.js';
import { InternalReportsModule } from '../internal-reports/internal-reports.module.js';
import { JwtAuthGuard } from '@app/common/common/guards/jwt-auth.guard.js';
import { RolesGuard } from '@app/common/common/guards/roles.guard.js';
import { OAuthModule } from '../oauth/oauth.module.js';
import { OAuthController } from '../oauth/oauth.controller.js';
import { OtpModule } from '../otp/otp.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { MfaController } from './mfa.controller.js';
import { OtpController } from './otp.controller.js';

@Module({
  imports: [
    UsersModule,
    AuditModule,
    OtpModule,
    OAuthModule,
    PaymentsModule,
    InternalReportsModule,
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('jwt.secret'),
        signOptions: {
          expiresIn: configService.getOrThrow<number>('jwt.expiresInSeconds'),
        },
      }),
    }),
  ],
  controllers: [AuthController, OtpController, MfaController, OAuthController],
  providers: [
    AuthService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AuthModule {}
