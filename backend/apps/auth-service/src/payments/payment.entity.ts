import { ApiProperty } from '@nestjs/swagger';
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
} from 'typeorm';
import { Order } from '../orders/order.entity.js';
import type { PaymentStatus } from './payment.types.js';

@Entity('payments')
export class Payment {
  @ApiProperty()
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Order, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  @ApiProperty({ example: 1 })
  @RelationId((payment: Payment) => payment.order)
  @Index()
  @Column({ name: 'order_id', type: 'int' })
  orderId: number;

  @ApiProperty({ example: 1 })
  @Index()
  @Column({ name: 'user_id', type: 'int' })
  userId: number;

  @ApiProperty({ example: 'yookassa' })
  @Column({ length: 32 })
  provider: string;

  @ApiProperty({ nullable: true })
  @Index({ unique: true })
  @Column({
    name: 'provider_payment_id',
    type: 'varchar',
    length: 255,
    nullable: true,
    unique: true,
  })
  providerPaymentId: string | null;

  @ApiProperty({ example: 39998, description: 'Amount in minor units' })
  @Column({ name: 'amount_minor', type: 'int' })
  amountMinor: number;

  @ApiProperty({ example: 'RUB' })
  @Column({ length: 3, default: 'RUB' })
  currency: string;

  @ApiProperty({ example: 'pending' })
  @Index()
  @Column({ type: 'varchar', length: 32, default: 'pending' })
  status: PaymentStatus;

  @Index({ unique: true })
  @Column({
    name: 'idempotency_key',
    type: 'varchar',
    length: 255,
    nullable: true,
    unique: true,
  })
  idempotencyKey: string | null;

  @ApiProperty({ nullable: true })
  @Column({ name: 'confirmation_url', type: 'text', nullable: true })
  confirmationUrl: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true })
  paidAt: Date | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, unknown> | null;

  @ApiProperty()
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty()
  @UpdateDateColumn()
  updatedAt: Date;
}
