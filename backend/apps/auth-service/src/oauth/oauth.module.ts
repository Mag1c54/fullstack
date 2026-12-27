import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module.js';
import { UsersModule } from '../users/users.module.js';
import { OAuthAccount } from './oauth-account.entity.js';
import { OAuthProviderService } from './oauth-provider.service.js';
import { OAuthService } from './oauth.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([OAuthAccount]), UsersModule, AuditModule],
  providers: [OAuthService, OAuthProviderService],
  exports: [OAuthService],
})
export class OAuthModule {}
