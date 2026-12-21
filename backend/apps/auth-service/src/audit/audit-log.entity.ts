import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('audit_logs')
export class AuditLog {
  @ApiProperty({ example: 1 })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ example: 'order.created' })
  @Index()
  @Column({ length: 100 })
  action: string;

  @ApiPropertyOptional({ example: 3, nullable: true })
  @Column({ type: 'int', nullable: true })
  actorId: number | null;

  @ApiPropertyOptional({ example: 'order', nullable: true })
  @Index()
  @Column({ type: 'varchar', length: 100, nullable: true })
  entityType: string | null;

  @ApiPropertyOptional({ example: '42', nullable: true })
  @Column({ type: 'varchar', length: 100, nullable: true })
  entityId: string | null;

  @ApiPropertyOptional({ example: 'a4f3c2', nullable: true })
  @Column({ type: 'varchar', length: 100, nullable: true })
  requestId: string | null;

  @ApiPropertyOptional({ example: { total: 199.99 }, type: 'object', additionalProperties: true })
  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, unknown> | null;

  @ApiProperty({ example: '2026-01-01T10:00:00.000Z' })
  @Index()
  @CreateDateColumn()
  createdAt: Date;
}
