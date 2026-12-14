import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  RelationId,
  ValueTransformer,
} from 'typeorm';
import { Product } from '../products/product.entity.js';
import { Order } from './order.entity.js';

const decimalTransformer: ValueTransformer = {
  to: (value: number | null) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};

@Entity('order_items')
export class OrderItem {
  @ApiProperty({ example: 1 })
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Order, (order) => order.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  @ApiProperty({ example: 1 })
  @RelationId((item: OrderItem) => item.order)
  orderId: number;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT', nullable: false })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @ApiProperty({ example: 1 })
  @RelationId((item: OrderItem) => item.product)
  productId: number;

  @ApiProperty({ example: 'Wireless Headphones' })
  @Column({ name: 'product_name', length: 150 })
  productName: string;

  @ApiProperty({ example: 'ELEC-001' })
  @Column({ name: 'product_sku', length: 50 })
  productSku: string;

  @ApiProperty({ example: 2 })
  @Column({ type: 'int' })
  quantity: number;

  @ApiProperty({ example: 199.99 })
  @Column({
    name: 'unit_price',
    type: 'decimal',
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  unitPrice: number;

  @ApiProperty({ example: '2026-01-01T10:00:00.000Z' })
  @CreateDateColumn()
  createdAt: Date;
}
