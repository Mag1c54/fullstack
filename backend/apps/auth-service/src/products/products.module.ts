import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module.js';
import { Product } from './product.entity.js';
import { ProductsV1Controller } from './products-v1.controller.js';
import { ProductsV2Controller } from './products-v2.controller.js';
import { ProductsService } from './products.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Product]), AuditModule],
  controllers: [ProductsV1Controller, ProductsV2Controller],
  providers: [ProductsService],
  exports: [ProductsService],
})
export class ProductsModule {}
