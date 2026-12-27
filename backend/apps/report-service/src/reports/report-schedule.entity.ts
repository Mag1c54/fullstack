import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('report_schedules')
@Index(['userId', 'createdAt'])
export class ReportSchedule {
  @ApiProperty({ format: 'uuid' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ example: 1 })
  @Column({ name: 'user_id', type: 'int' })
  userId: number;

  @ApiProperty({ example: 'orders' })
  @Column({ length: 32 })
  type: string;

  @ApiProperty({ example: 'xlsx' })
  @Column({ length: 8 })
  format: string;

  @ApiProperty({ example: '0 9 * * 1' })
  @Column({ length: 120 })
  cron: string;

  @ApiProperty({ type: Object })
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  params: Record<string, unknown>;

  @ApiProperty({ type: [String], example: ['admin@example.com'] })
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  recipients: string[];

  @ApiProperty({ example: true })
  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  @ApiPropertyOptional({ nullable: true })
  @Column({ name: 'next_run_at', type: 'timestamptz', nullable: true })
  @Index()
  nextRunAt: Date | null;

  @ApiPropertyOptional({ nullable: true })
  @Column({ name: 'last_run_at', type: 'timestamptz', nullable: true })
  lastRunAt: Date | null;

  @ApiProperty()
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @ApiProperty()
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
