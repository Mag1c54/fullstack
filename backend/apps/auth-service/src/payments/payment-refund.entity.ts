import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Payment } from './payment.entity.js';
import type { PaymentRefundStatus } from './payment.types.js';

@Entity('payment_refunds')
export class PaymentRefund {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Payment, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'payment_id' })
  payment: Payment;

  @Index()
  @Column({ name: 'payment_id', type: 'uuid' })
  paymentId: string;

  @Column({
    name: 'provider_refund_id',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  providerRefundId: string | null;

  @Column({ name: 'amount_minor', type: 'int' })
  amountMinor: number;

  @Column({ length: 3, default: 'RUB' })
  currency: string;

  @Index()
  @Column({ type: 'varchar', length: 32, default: 'pending' })
  status: PaymentRefundStatus;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Index({ unique: true })
  @Column({
    name: 'idempotency_key',
    type: 'varchar',
    length: 255,
    nullable: true,
    unique: true,
  })
  idempotencyKey: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
