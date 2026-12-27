import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

@Entity('webhook_events')
export class WebhookEvent {
  @PrimaryColumn({ type: 'varchar', length: 255 })
  id: string;

  @Column({ length: 120 })
  type: string;

  @Column({ type: 'int', default: 1 })
  version: number;

  @Column({ length: 32, default: 'internal' })
  source: string;

  @Column({ type: 'jsonb' })
  payload: Record<string, unknown>;

  @CreateDateColumn()
  createdAt: Date;
}
