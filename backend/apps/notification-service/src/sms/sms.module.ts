import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthAudienceClient } from '../email/auth-audience.client.js';
import { InternalSmsController } from './internal-sms.controller.js';
import { MockSmsProvider, SmsRuProvider } from './sms.provider.js';
import { SMS_PROVIDER_TOKEN } from './sms.constants.js';
import { SmsCampaign } from './sms-campaign.entity.js';
import { SmsController } from './sms.controller.js';
import { SmsMessage } from './sms-message.entity.js';
import { SmsOptOut } from './sms-opt-out.entity.js';
import { SmsProcessor } from './sms.processor.js';
import { SmsService } from './sms.service.js';
import { SmsTemplate } from './sms-template.entity.js';
import type { SmsProvider } from './sms.types.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([SmsTemplate, SmsCampaign, SmsMessage, SmsOptOut]),
  ],
  controllers: [SmsController, InternalSmsController],
  providers: [
    SmsService,
    SmsProcessor,
    AuthAudienceClient,
    {
      provide: SMS_PROVIDER_TOKEN,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): SmsProvider => {
        const mode = (configService.get<string>('sms.provider') ?? 'mock')
          .trim()
          .toLowerCase();
        if (mode === 'smsru') {
          return new SmsRuProvider(configService);
        }
        if (mode === 'mock') {
          return new MockSmsProvider();
        }
        throw new Error(`Unsupported SMS provider: ${mode}`);
      },
    },
  ],
  exports: [SmsService],
})
export class SmsModule {}
