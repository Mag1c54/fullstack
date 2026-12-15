import { Global, Module } from '@nestjs/common';
import { QueueModule } from './queue.module.js';
import { NotificationsProcessor } from './notifications.processor.js';
import { NotificationsService } from './notifications.service.js';

@Global()
@Module({
  imports: [QueueModule],
  providers: [NotificationsService, NotificationsProcessor],
  exports: [NotificationsService],
})
export class NotificationsModule {}
