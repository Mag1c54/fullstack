import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('incoming_webhook_events')
@Index('uq_incoming_webhook_event', ['provider', 'providerEventId'], {
  unique: true,
})
export class IncomingWebhookEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 64 })
  provider: string;

  @Column({ name: 'provider_event_id', length: 255 })
  providerEventId: string;

  @Column({ name: 'event_type', type: 'varchar', length: 120, nullable: true })
  eventType: string | null;

  @Column({ type: 'jsonb', nullable: true })
  payload: Record<string, unknown> | null;

  @Column({ length: 32, default: 'received' })
  status: string;

  @Column({ name: 'processed_at', type: 'timestamptz', nullable: true })
  processedAt: Date | null;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
