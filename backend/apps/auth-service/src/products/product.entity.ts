import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  ValueTransformer,
} from 'typeorm';
import { ProductCategory } from './product-category.enum.js';

const decimalTransformer: ValueTransformer = {
  to: (value: number | null) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};

@Entity('products')
export class Product {
  @ApiProperty({ example: 1 })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ example: 'ELEC-001' })
  @Index({ unique: true })
  @Column({ length: 50, unique: true })
  sku: string;

  @ApiProperty({ example: 'Wireless Headphones' })
  @Index()
  @Column({ length: 150 })
  name: string;

  @ApiPropertyOptional({ example: 'Noise-cancelling over-ear headphones', nullable: true })
  @Column({ type: 'text', nullable: true })
  description: string | null;

  @ApiProperty({ example: 199.99 })
  @Index()
  @Column({ type: 'decimal', precision: 12, scale: 2, transformer: decimalTransformer })
  price: number;

  @ApiProperty({ example: 25 })
  @Column({ type: 'int', default: 0 })
  stock: number;

  @ApiProperty({ enum: ProductCategory, example: ProductCategory.ELECTRONICS })
  @Index()
  @Column({ type: 'enum', enum: ProductCategory, default: ProductCategory.OTHER })
  category: ProductCategory;

  @ApiProperty({ example: 4.5, minimum: 0, maximum: 5 })
  @Column({
    type: 'decimal',
    precision: 2,
    scale: 1,
    default: 0,
    transformer: decimalTransformer,
  })
  rating: number;

  @ApiProperty({ example: true })
  @Column({ default: true })
  isActive: boolean;

  @ApiProperty({ example: '2026-01-01T10:00:00.000Z' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ example: '2026-01-01T10:00:00.000Z' })
  @UpdateDateColumn()
  updatedAt: Date;
}
