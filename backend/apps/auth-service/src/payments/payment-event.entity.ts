import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('payment_events')
@Index('uq_payment_event_provider_event', ['provider', 'providerEventId'], {
  unique: true,
})
export class PaymentEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 32 })
  provider: string;

  @Column({ name: 'provider_event_id', length: 255 })
  providerEventId: string;

  @Column({ name: 'event_type', length: 120 })
  eventType: string;

  @Column({ type: 'jsonb', nullable: true })
  payload: Record<string, unknown> | null;

  @Column({ name: 'processed_at', type: 'timestamptz', nullable: true })
  processedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
