import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../users/user.entity.js';

@Entity('chat_messages')
export class ChatMessage {
  @ApiProperty({ example: 1 })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ example: 'Hello team!' })
  @Column({ type: 'text' })
  content: string;

  @ApiProperty({ example: 1 })
  @Column({ name: 'author_id' })
  authorId: number;

  @ApiProperty({ type: () => User })
  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'author_id' })
  author: User;

  @ApiProperty({ example: '2026-01-01T10:00:00.000Z' })
  @Index()
  @CreateDateColumn()
  createdAt: Date;
}
