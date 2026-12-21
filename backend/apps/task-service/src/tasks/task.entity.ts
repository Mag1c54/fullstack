import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { TaskStatus } from './task-status.enum.js';

/**
 * Employee summary embedded into task responses. It is resolved on read via
 * gRPC from employee-service and is never persisted by task-service.
 */
export interface AssignedEmployeeView {
  id: number;
  name: string;
  email: string;
  position: string;
  status: string;
  departmentId: number;
  departmentName: string;
}

@Entity('tasks')
export class Task {
  @ApiProperty({ example: 1 })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ example: 'Prepare quarterly report' })
  @Column({ length: 200 })
  title: string;

  @ApiPropertyOptional({ example: 'Collect metrics and prepare slides', nullable: true })
  @Column({ type: 'text', nullable: true })
  description: string | null;

  @ApiProperty({ enum: TaskStatus, example: TaskStatus.TODO })
  @Index()
  @Column({ type: 'enum', enum: TaskStatus, default: TaskStatus.TODO })
  status: TaskStatus;

  @ApiPropertyOptional({ example: 1, nullable: true })
  @Index()
  @Column({ name: 'assigned_employee_id', type: 'int', nullable: true })
  assignedEmployeeId: number | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Employee summary resolved from employee-service over gRPC',
  })
  assignedEmployee?: AssignedEmployeeView | null;

  @ApiProperty({ example: '2026-01-01T10:00:00.000Z' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ example: '2026-01-01T10:00:00.000Z' })
  @UpdateDateColumn()
  updatedAt: Date;
}
