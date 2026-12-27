export interface WebhookDeliveryJobData {
  kind: 'delivery';
  deliveryId: string;
  generation?: number;
}

export interface WebhookIncomingJobData {
  kind: 'incoming';
  incomingId: string;
}

export type WebhookJobData = WebhookDeliveryJobData | WebhookIncomingJobData;
