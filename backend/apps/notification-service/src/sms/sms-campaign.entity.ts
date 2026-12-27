import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type SmsCampaignStatus =
  'draft' | 'scheduled' | 'sending' | 'sent' | 'cancelled';

export interface SmsAudienceFilter {
  roles?: string[];
  phones?: string[];
  activeOnly?: boolean;
}

@Entity('sms_campaigns')
export class SmsCampaign {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 180 })
  name: string;

  @Column({ name: 'template_code', length: 100 })
  templateCode: string;

  @Index()
  @Column({ type: 'varchar', length: 32, default: 'draft' })
  status: SmsCampaignStatus;

  @Column({ name: 'scheduled_at', type: 'timestamptz', nullable: true })
  scheduledAt: Date | null;

  @Column({ name: 'audience_filter', type: 'jsonb', nullable: true })
  audienceFilter: SmsAudienceFilter | null;

  @Column({ name: 'created_by', type: 'int', nullable: true })
  createdBy: number | null;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  stats: Record<string, number>;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
