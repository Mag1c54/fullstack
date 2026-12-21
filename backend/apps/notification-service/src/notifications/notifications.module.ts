import { Global, Module } from '@nestjs/common';
import { NotificationsConsumer } from './notifications.consumer.js';
import { NotificationsProcessor } from './notifications.processor.js';
import { NotificationsService } from './notifications.service.js';
import { QueueModule } from './queue.module.js';

@Global()
@Module({
  imports: [QueueModule],
  providers: [NotificationsService, NotificationsProcessor, NotificationsConsumer],
  exports: [NotificationsService],
})
export class NotificationsModule {}
