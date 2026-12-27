import { Injectable } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { SmsService } from '../sms/sms.service.js';
import { EmailService } from './email.service.js';

@Injectable()
export class CampaignScheduler {
  constructor(
    private readonly emailService: EmailService,
    private readonly smsService: SmsService,
  ) {}

  @Interval('email-scheduled-campaigns', 30_000)
  async processEmailCampaigns(): Promise<void> {
    await this.emailService.sendDueScheduledCampaigns();
  }

  @Interval('sms-scheduled-campaigns', 30_000)
  async processSmsCampaigns(): Promise<void> {
    await this.smsService.sendDueScheduledCampaigns();
  }
}
