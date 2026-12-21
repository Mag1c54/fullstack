import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  RelationId,
  UpdateDateColumn,
  ValueTransformer,
} from 'typeorm';
import { User } from '../users/user.entity.js';
import { OrderItem } from './order-item.entity.js';
import { OrderStatus } from './order-status.enum.js';

const decimalTransformer: ValueTransformer = {
  to: (value: number | null) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};

@Entity('orders')
export class Order {
  @ApiProperty({ example: 1 })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ example: 'ORD-20260101-AB12CD' })
  @Index({ unique: true })
  @Column({ name: 'order_number', length: 40, unique: true })
  orderNumber: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT', nullable: false })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ApiProperty({ example: 3 })
  @RelationId((order: Order) => order.user)
  userId: number;

  @ApiProperty({ enum: OrderStatus, example: OrderStatus.PENDING })
  @Index()
  @Column({ type: 'enum', enum: OrderStatus, default: OrderStatus.PENDING })
  status: OrderStatus;

  @ApiProperty({ example: 399.98 })
  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0, transformer: decimalTransformer })
  total: number;

  @ApiProperty({ example: '221B Baker Street, London' })
  @Column({ name: 'shipping_address', length: 500 })
  shippingAddress: string;

  @ApiPropertyOptional({ example: 'Please call before delivery', nullable: true })
  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @ApiProperty({ type: () => [OrderItem] })
  @OneToMany(() => OrderItem, (item) => item.order, { cascade: ['insert'] })
  items: OrderItem[];

  @ApiProperty({ example: '2026-01-01T10:00:00.000Z' })
  @Index()
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ example: '2026-01-01T10:00:00.000Z' })
  @UpdateDateColumn()
  updatedAt: Date;
}
