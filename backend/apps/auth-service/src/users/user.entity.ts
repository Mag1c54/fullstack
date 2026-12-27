import {
  ApiHideProperty,
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger';
import { Exclude } from 'class-transformer';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { UserRole } from './user-role.enum.js';

@Entity('users')
export class User {
  @ApiProperty({ example: 1 })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ example: 'John Doe' })
  @Column({ length: 100 })
  name: string;

  @ApiProperty({ example: 'john@example.com' })
  @Index({ unique: true })
  @Column({ length: 255, unique: true })
  email: string;

  @ApiPropertyOptional({ example: '+79990000000' })
  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  @ApiHideProperty()
  @Exclude()
  @Column({ select: false })
  passwordHash: string;

  @ApiProperty({ enum: UserRole, example: UserRole.USER })
  @Column({ type: 'enum', enum: UserRole, default: UserRole.USER })
  role: UserRole;

  @ApiProperty({ example: true })
  @Column({ default: true })
  isActive: boolean;

  @ApiProperty({ example: true })
  @Column({ name: 'password_set', default: true })
  passwordSet: boolean;

  @ApiProperty({ example: '2026-01-01T10:00:00.000Z' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ example: '2026-01-01T10:00:00.000Z' })
  @UpdateDateColumn()
  updatedAt: Date;
}
