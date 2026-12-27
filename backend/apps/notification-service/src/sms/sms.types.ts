export interface SmsJobData {
  messageId: string;
  phone: string;
  text: string;
}

export interface SmsSendResult {
  providerMessageId: string;
}

export interface SmsProvider {
  readonly name: string;
  send(input: { phone: string; text: string }): Promise<SmsSendResult>;
}
