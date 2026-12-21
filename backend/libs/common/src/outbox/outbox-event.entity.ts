import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('outbox_events')
@Index('idx_outbox_pending', [
  'published',
  'processing',
  'processingUntil',
  'nextAttemptAt',
])
export class OutboxEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 120 })
  eventType: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  aggregateType: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  aggregateId: string | null;

  // Deliberately typed as `object` (not Record<string, unknown>) to avoid
  // TypeScript TS2769 when passing typed event payload interfaces to TypeORM.
  @Column({ type: 'jsonb' })
  payload: object;

  @Column({ type: 'varchar', length: 128, nullable: true })
  traceId: string | null;

  @Column({ default: false })
  published: boolean;

  @Column({ default: false })
  processing: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  processingUntil: Date | null;

  @Column({ type: 'timestamptz', default: () => 'CURRENT_TIMESTAMP' })
  nextAttemptAt: Date;

  @Column({ default: 0 })
  attempts: number;

  @Column({ type: 'text', nullable: true })
  lastError: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  publishedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
