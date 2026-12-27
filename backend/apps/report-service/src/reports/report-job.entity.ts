import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('report_jobs')
@Index(['userId', 'createdAt'])
export class ReportJob {
  @ApiProperty({ format: 'uuid' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ example: 1 })
  @Index()
  @Column({ name: 'user_id', type: 'int' })
  userId: number;

  @ApiProperty({ example: 'orders' })
  @Column({ length: 32 })
  type: string;

  @ApiProperty({ example: 'xlsx' })
  @Column({ length: 8 })
  format: string;

  @ApiProperty({ type: Object })
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  params: Record<string, unknown>;

  @ApiProperty({ type: [String], example: [] })
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  recipients: string[];

  @ApiProperty({ example: 'queued' })
  @Index()
  @Column({ length: 16, default: 'queued' })
  status: string;

  @ApiProperty({ example: 0 })
  @Column({ type: 'int', default: 0 })
  progress: number;

  @ApiPropertyOptional({ nullable: true })
  @Column({ name: 'file_key', type: 'varchar', length: 512, nullable: true })
  fileKey: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Column({ name: 'file_name', type: 'varchar', length: 255, nullable: true })
  fileName: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Column({ name: 'mime_type', type: 'varchar', length: 120, nullable: true })
  mimeType: string | null;

  @ApiPropertyOptional({ nullable: true })
  @Column({
    name: 'size_bytes',
    type: 'bigint',
    nullable: true,
    transformer: {
      to: (value: number | null) => value,
      from: (value: string | number | null) =>
        value === null || value === undefined ? null : Number(value),
    },
  })
  sizeBytes: number | null;

  @ApiPropertyOptional({ nullable: true })
  @Column({ type: 'text', nullable: true })
  error: string | null;

  @ApiProperty({ example: 0 })
  @Column({ type: 'int', default: 0 })
  attempts: number;

  @ApiPropertyOptional({ nullable: true })
  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt: Date | null;

  @ApiPropertyOptional({ nullable: true })
  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt: Date | null;

  @ApiProperty()
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @ApiProperty()
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
