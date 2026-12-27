import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type SmsMessageStatus =
  'queued' | 'sent' | 'delivered' | 'failed' | 'cancelled';

@Entity('sms_messages')
@Index('uq_sms_message_campaign_phone', ['campaignId', 'phone'], {
  unique: true,
})
export class SmsMessage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'campaign_id', type: 'uuid', nullable: true })
  campaignId: string | null;

  @Index()
  @Column({ length: 20 })
  phone: string;

  @Column({ name: 'user_id', type: 'int', nullable: true })
  userId: number | null;

  @Column({ type: 'text' })
  text: string;

  @Column({ type: 'int', default: 1 })
  segments: number;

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
  status: SmsMessageStatus;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  @Column({ type: 'int', default: 0 })
  attempts: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
