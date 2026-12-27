import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type EmailDeliveryStatus =
  | 'queued'
  | 'sent'
  | 'delivered'
  | 'bounced'
  | 'complained'
  | 'failed'
  | 'cancelled';

@Entity('email_deliveries')
@Index(
  'uq_email_delivery_campaign_recipient',
  ['campaignId', 'recipientEmail'],
  {
    unique: true,
  },
)
export class EmailDelivery {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'campaign_id', type: 'uuid', nullable: true })
  campaignId: string | null;

  @Index()
  @Column({ name: 'recipient_email', length: 255 })
  recipientEmail: string;

  @Column({ name: 'user_id', type: 'int', nullable: true })
  userId: number | null;

  @Index({ unique: true })
  @Column({
    name: 'dedupe_key',
    type: 'varchar',
    length: 240,
    nullable: true,
    unique: true,
  })
  dedupeKey: string | null;

  @Column({
    name: 'provider_message_id',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  providerMessageId: string | null;

  @Column({ type: 'varchar', length: 32, default: 'queued' })
  status: EmailDeliveryStatus;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  @Column({ type: 'int', default: 0 })
  attempts: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
