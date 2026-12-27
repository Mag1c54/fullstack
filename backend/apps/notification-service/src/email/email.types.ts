export interface EmailJobData {
  deliveryId: string;
  to: string;
  subject: string;
  html?: string;
  text?: string;
  headers?: Record<string, string>;
  campaignId?: string | null;
}
