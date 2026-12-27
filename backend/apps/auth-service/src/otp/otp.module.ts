import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module.js';
import { UsersModule } from '../users/users.module.js';
import { MfaService } from './mfa.service.js';
import { NotificationClient } from './notification.client.js';
import { OtpService } from './otp.service.js';
import { UserMfa } from './user-mfa.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([UserMfa]), UsersModule, AuditModule],
  providers: [OtpService, MfaService, NotificationClient],
  exports: [OtpService, MfaService, NotificationClient],
})
export class OtpModule {}
