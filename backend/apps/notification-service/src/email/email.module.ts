import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailModule, LogMailTransport, SmtpTransport } from '@nestjs/mail';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthAudienceClient } from './auth-audience.client.js';
import { EmailCampaign } from './email-campaign.entity.js';
import { EmailDelivery } from './email-delivery.entity.js';
import { EmailSuppression } from './email-suppression.entity.js';
import { EmailTemplate } from './email-template.entity.js';
import { EmailController } from './email.controller.js';
import { EmailProcessor } from './email.processor.js';
import { EmailService } from './email.service.js';
import { InternalEmailController } from './internal-email.controller.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      EmailTemplate,
      EmailCampaign,
      EmailDelivery,
      EmailSuppression,
    ]),
    MailModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const transportMode =
          configService.get<string>('mail.transport') ?? 'log';
        const host = configService.get<string>('mail.host') ?? 'localhost';
        const port = configService.get<number>('mail.port') ?? 1025;
        const user = configService.get<string>('mail.user');
        const password = configService.get<string>('mail.password');

        const transport =
          transportMode === 'smtp'
            ? new SmtpTransport({
                host,
                port,
                secure: port === 465,
                startTls: 'opportunistic',
                ...(user
                  ? {
                      auth: {
                        user,
                        pass: password ?? '',
                      },
                    }
                  : {}),
              })
            : new LogMailTransport({ body: false });

        return {
          transport,
          from: configService.getOrThrow<string>('mail.from'),
          ...(configService.get<string>('mail.replyTo')
            ? { replyTo: configService.get<string>('mail.replyTo') }
            : {}),
          retry: 1,
        };
      },
    }),
  ],
  controllers: [EmailController, InternalEmailController],
  providers: [EmailService, EmailProcessor, AuthAudienceClient],
  exports: [EmailService],
})
export class EmailModule {}
