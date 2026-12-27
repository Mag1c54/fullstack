import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SmsProvider, SmsSendResult } from './sms.types.js';

@Injectable()
export class MockSmsProvider implements SmsProvider {
  readonly name = 'mock';

  async send(_input: { phone: string; text: string }): Promise<SmsSendResult> {
    return { providerMessageId: `mock-sms-${randomUUID()}` };
  }
}

@Injectable()
export class SmsRuProvider implements SmsProvider {
  readonly name = 'smsru';

  constructor(private readonly configService: ConfigService) {}

  async send(input: { phone: string; text: string }): Promise<SmsSendResult> {
    const apiId = this.configService.get<string>('sms.smsruApiId');
    if (!apiId) {
      throw new Error('SMSRU_API_ID is not configured');
    }
    const from = this.configService.get<string>('sms.smsruFrom');
    const testMode = this.configService.get<boolean>('sms.testMode') ?? true;

    const body = new URLSearchParams();
    body.set('api_id', apiId);
    body.set('to', input.phone.replace(/^\+/, ''));
    body.set('msg', input.text);
    body.set('json', '1');
    if (from) {
      body.set('from', from);
    }
    if (testMode) {
      body.set('test', '1');
    }

    const response = await fetch('https://sms.ru/sms/send', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new Error(`SMS.ru responded with ${response.status}`);
    }
    const payload = (await response.json()) as {
      status?: string;
      status_text?: string;
      sms?: Record<
        string,
        { status?: string; status_text?: string; sms_id?: string }
      >;
    };
    if (payload.status !== 'OK') {
      throw new Error(
        `SMS.ru rejected the request: ${payload.status_text ?? payload.status ?? 'unknown'}`,
      );
    }
    const entries = Object.values(payload.sms ?? {});
    const first = entries[0];
    if (!first || first.status !== 'OK' || !first.sms_id) {
      throw new Error(
        `SMS.ru delivery rejected: ${first?.status_text ?? first?.status ?? 'no recipients'}`,
      );
    }
    return { providerMessageId: first.sms_id };
  }
}
