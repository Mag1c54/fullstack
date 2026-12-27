import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InternalNotificationsController } from './internal-notifications.controller.js';
import { NotificationDelivery } from './notification-delivery.entity.js';
import { NotificationPreference } from './notification-preference.entity.js';
import { Notification } from './notification.entity.js';
import { NotificationsConsumer } from './notifications.consumer.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsProcessor } from './notifications.processor.js';
import { NotificationsService } from './notifications.service.js';
import { NotificationsStreamService } from './notifications-stream.service.js';
import { QueueModule } from './queue.module.js';

@Global()
@Module({
  imports: [
    QueueModule,
    TypeOrmModule.forFeature([
      Notification,
      NotificationPreference,
      NotificationDelivery,
    ]),
  ],
  controllers: [NotificationsController, InternalNotificationsController],
  providers: [
    NotificationsService,
    NotificationsStreamService,
    NotificationsProcessor,
    NotificationsConsumer,
  ],
  exports: [NotificationsService, NotificationsStreamService],
})
export class NotificationsModule {}
