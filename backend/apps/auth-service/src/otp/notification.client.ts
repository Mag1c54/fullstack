import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class NotificationClient {
  private readonly logger = new Logger('NotificationClient');

  constructor(private readonly configService: ConfigService) {}

  private get baseUrl(): string {
    return this.configService
      .getOrThrow<string>('services.notificationUrl')
      .replace(/\/+$/, '');
  }

  private get internalToken(): string {
    return this.configService.getOrThrow<string>('security.internalApiKey');
  }

  async sendEmail(input: {
    to: string;
    subject: string;
    text: string;
    html?: string;
    dedupeKey?: string;
  }): Promise<void> {
    await this.post('/api/internal/email/send', input);
  }

  async sendSms(input: {
    phone: string;
    text: string;
    dedupeKey?: string;
  }): Promise<void> {
    await this.post('/api/internal/sms/send', input);
  }

  private async post(path: string, body: unknown): Promise<void> {
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-token': this.internalToken,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) {
        throw new Error(
          `notification-service responded with ${response.status}`,
        );
      }
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: 'notification.dispatch_failed',
          path,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      throw error instanceof Error ? error : new Error(String(error));
    }
  }
}
