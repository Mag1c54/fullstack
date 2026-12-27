import './setup-env.js';
import pg from 'pg';
import { DataSource } from 'typeorm';
import { AuditLog } from '../apps/auth-service/src/audit/audit-log.entity.js';
import { ChatMessage } from '../apps/auth-service/src/chat/chat-message.entity.js';
import { OrderItem } from '../apps/auth-service/src/orders/order-item.entity.js';
import { Order } from '../apps/auth-service/src/orders/order.entity.js';
import { Product } from '../apps/auth-service/src/products/product.entity.js';
import { OAuthAccount } from '../apps/auth-service/src/oauth/oauth-account.entity.js';
import { PaymentEvent } from '../apps/auth-service/src/payments/payment-event.entity.js';
import { PaymentRefund } from '../apps/auth-service/src/payments/payment-refund.entity.js';
import { Payment } from '../apps/auth-service/src/payments/payment.entity.js';
import { UserMfa } from '../apps/auth-service/src/otp/user-mfa.entity.js';
import { IncomingWebhookEvent } from '../apps/notification-service/src/webhooks/incoming-webhook-event.entity.js';
import { WebhookDeliveryAttempt } from '../apps/notification-service/src/webhooks/webhook-delivery-attempt.entity.js';
import { WebhookDelivery } from '../apps/notification-service/src/webhooks/webhook-delivery.entity.js';
import { WebhookEndpoint } from '../apps/notification-service/src/webhooks/webhook-endpoint.entity.js';
import { WebhookEvent } from '../apps/notification-service/src/webhooks/webhook-event.entity.js';
import { User } from '../apps/auth-service/src/users/user.entity.js';
import { Department } from '../apps/employee-service/src/departments/department.entity.js';
import { Employee } from '../apps/employee-service/src/employees/employee.entity.js';
import { EmailCampaign } from '../apps/notification-service/src/email/email-campaign.entity.js';
import { EmailDelivery } from '../apps/notification-service/src/email/email-delivery.entity.js';
import { EmailSuppression } from '../apps/notification-service/src/email/email-suppression.entity.js';
import { EmailTemplate } from '../apps/notification-service/src/email/email-template.entity.js';
import { NotificationDelivery } from '../apps/notification-service/src/notifications/notification-delivery.entity.js';
import { NotificationPreference } from '../apps/notification-service/src/notifications/notification-preference.entity.js';
import { Notification } from '../apps/notification-service/src/notifications/notification.entity.js';
import { SmsCampaign } from '../apps/notification-service/src/sms/sms-campaign.entity.js';
import { SmsMessage } from '../apps/notification-service/src/sms/sms-message.entity.js';
import { SmsOptOut } from '../apps/notification-service/src/sms/sms-opt-out.entity.js';
import { SmsTemplate } from '../apps/notification-service/src/sms/sms-template.entity.js';
import { ReportJob } from '../apps/report-service/src/reports/report-job.entity.js';
import { ReportSchedule } from '../apps/report-service/src/reports/report-schedule.entity.js';
import { Task } from '../apps/task-service/src/tasks/task.entity.js';
import { OutboxEvent } from '../libs/common/src/outbox/outbox-event.entity.js';

const { Client } = pg;

const host = process.env.DB_HOST ?? 'localhost';
const port = Number(process.env.DB_PORT ?? 5432);
const username = process.env.DB_USERNAME ?? 'postgres';
const password = process.env.DB_PASSWORD ?? 'postgres';

interface TestDatabase {
  name: string;
  entities: Function[];
}

function assertSafeDatabaseName(database: string): void {
  if (!/^[a-zA-Z0-9_]+$/.test(database)) {
    throw new Error(`Unsafe test database name: ${database}`);
  }
}

/**
 * Creates dedicated e2e databases per stateful service (auth_test,
 * employee_test, task_test) if they do not exist yet and builds their schema
 * once. Spec files only truncate tables, so workers never race the schema
 * builder and never touch the development databases.
 */
export default async function globalSetup(): Promise<void> {
  const databases: TestDatabase[] = [
    {
      name: process.env.AUTH_DB_DATABASE ?? 'auth_test',
      entities: [
        User,
        Product,
        Order,
        OrderItem,
        AuditLog,
        ChatMessage,
        UserMfa,
        OAuthAccount,
        Payment,
        PaymentRefund,
        PaymentEvent,
      ],
    },
    {
      name: process.env.EMPLOYEE_DB_DATABASE ?? 'employee_test',
      entities: [Department, Employee, OutboxEvent],
    },
    {
      name: process.env.TASK_DB_DATABASE ?? 'task_test',
      entities: [Task, OutboxEvent],
    },
    {
      name: process.env.NOTIFICATION_DB_DATABASE ?? 'notification_test',
      entities: [
        Notification,
        NotificationPreference,
        NotificationDelivery,
        EmailTemplate,
        EmailCampaign,
        EmailDelivery,
        EmailSuppression,
        SmsTemplate,
        SmsCampaign,
        SmsMessage,
        SmsOptOut,
        WebhookEndpoint,
        WebhookDelivery,
        WebhookDeliveryAttempt,
        WebhookEvent,
        IncomingWebhookEvent,
      ],
    },
    {
      name: process.env.REPORT_DB_DATABASE ?? 'report_test',
      entities: [ReportJob, ReportSchedule],
    },
  ];

  for (const database of databases) {
    assertSafeDatabaseName(database.name);
  }

  const client = new Client({
    host,
    port,
    user: username,
    password,
    database: 'postgres',
  });

  await client.connect();
  try {
    for (const database of databases) {
      const existing = await client.query(
        'SELECT 1 FROM pg_database WHERE datname = $1',
        [database.name],
      );

      if (existing.rowCount === 0) {
        await client.query(`CREATE DATABASE "${database.name}"`);
        console.log(`[e2e] created database ${database.name}`);
      }
    }
  } finally {
    await client.end();
  }

  for (const database of databases) {
    const dataSource = new DataSource({
      type: 'postgres',
      host,
      port,
      username,
      password,
      database: database.name,
      entities: database.entities,
      synchronize: true,
      dropSchema: true,
    });

    await dataSource.initialize();
    await dataSource.destroy();
  }
}
