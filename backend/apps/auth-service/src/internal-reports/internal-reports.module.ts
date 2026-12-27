import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from '../audit/audit-log.entity.js';
import { Order } from '../orders/order.entity.js';
import { Payment } from '../payments/payment.entity.js';
import { Product } from '../products/product.entity.js';
import { User } from '../users/user.entity.js';
import { InternalReportsController } from './internal-reports.controller.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Order, Product, Payment, AuditLog, User]),
  ],
  controllers: [InternalReportsController],
})
export class InternalReportsModule {}
