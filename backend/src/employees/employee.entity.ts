import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  RelationId,
  UpdateDateColumn,
  ValueTransformer,
} from 'typeorm';
import { Department } from '../departments/department.entity.js';
import { EmployeeStatus } from './employee-status.enum.js';

const decimalTransformer: ValueTransformer = {
  to: (value: number | null) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};

@Entity('employees')
export class Employee {
  @ApiProperty({ example: 1 })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ example: 'Alex Johnson' })
  @Column({ length: 120 })
  name: string;

  @ApiProperty({ example: 'alex.johnson@example.com' })
  @Index({ unique: true })
  @Column({ length: 255, unique: true })
  email: string;

  @ApiPropertyOptional({ example: 'Senior Engineer', nullable: true })
  @Column({ type: 'varchar', length: 120, nullable: true })
  position: string | null;

  @ApiPropertyOptional({ example: 5500, nullable: true })
  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  salary: number | null;

  @ApiProperty({ enum: EmployeeStatus, example: EmployeeStatus.ACTIVE })
  @Index()
  @Column({ type: 'enum', enum: EmployeeStatus, default: EmployeeStatus.ACTIVE })
  status: EmployeeStatus;

  @ApiPropertyOptional({ example: 'employees/1/avatar.jpg', nullable: true })
  @Column({ type: 'varchar', length: 500, nullable: true })
  imageKey: string | null;

  @ManyToOne(() => Department, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'department_id' })
  department: Department | null;

  @ApiPropertyOptional({ example: 1, nullable: true })
  @RelationId((employee: Employee) => employee.department)
  departmentId: number | null;

  @ApiProperty({ example: '2026-01-01T10:00:00.000Z' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ example: '2026-01-01T10:00:00.000Z' })
  @UpdateDateColumn()
  updatedAt: Date;
}
