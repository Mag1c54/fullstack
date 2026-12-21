import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OutboxEvent } from './outbox-event.entity.js';
import { OutboxPublisherService } from './outbox-publisher.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([OutboxEvent])],
  providers: [OutboxPublisherService],
  exports: [OutboxPublisherService, TypeOrmModule],
})
export class OutboxModule {}
