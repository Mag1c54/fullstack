import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type EmailSuppressionReason =
  'unsubscribed' | 'hard_bounce' | 'complaint';

@Entity('email_suppressions')
export class EmailSuppression {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ length: 255, unique: true })
  email: string;

  @Column({ type: 'varchar', length: 32 })
  reason: EmailSuppressionReason;

  @Column({ type: 'varchar', length: 120, nullable: true })
  source: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
