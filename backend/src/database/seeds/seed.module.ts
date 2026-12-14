import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../../audit/audit.module.js';
import { OrdersModule } from '../../orders/orders.module.js';
import { Order } from '../../orders/order.entity.js';
import { ProductsModule } from '../../products/products.module.js';
import { Product } from '../../products/product.entity.js';
import { User } from '../../users/user.entity.js';
import { UsersModule } from '../../users/users.module.js';
import { SeedService } from './seed.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Product, Order]),
    UsersModule,
    ProductsModule,
    OrdersModule,
    AuditModule,
  ],
  providers: [SeedService],
  exports: [SeedService],
})
export class SeedModule {}
