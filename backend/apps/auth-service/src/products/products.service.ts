import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { buildPaginationMeta, calculateSkip } from '@app/common/common/utils/pagination.js';
import type { PaginationMeta } from '@app/common/common/utils/pagination.js';
import type { CreateProductDto } from './dto/create-product.dto.js';
import type { QueryProductsDto } from './dto/query-products.dto.js';
import type { UpdateProductDto } from './dto/update-product.dto.js';
import { Product } from './product.entity.js';

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly productsRepository: Repository<Product>,
  ) {}

  async findAll(query: QueryProductsDto): Promise<{ items: Product[]; meta: PaginationMeta }> {
    if (
      query.minPrice !== undefined &&
      query.maxPrice !== undefined &&
      query.minPrice > query.maxPrice
    ) {
      throw new BadRequestException('minPrice cannot be greater than maxPrice');
    }

    const builder = this.productsRepository
      .createQueryBuilder('product')
      .where('product.isActive = :isActive', { isActive: true });

    if (query.search) {
      builder.andWhere(
        '(product.name ILIKE :search OR product.description ILIKE :search OR product.sku ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    if (query.category) {
      builder.andWhere('product.category = :category', { category: query.category });
    }

    if (query.minPrice !== undefined) {
      builder.andWhere('product.price >= :minPrice', { minPrice: query.minPrice });
    }

    if (query.maxPrice !== undefined) {
      builder.andWhere('product.price <= :maxPrice', { maxPrice: query.maxPrice });
    }

    if (query.inStock !== undefined) {
      builder.andWhere(query.inStock ? 'product.stock > 0' : 'product.stock = 0');
    }

    builder
      .orderBy(`product.${query.sortBy}`, query.order.toUpperCase() as 'ASC' | 'DESC')
      .skip(calculateSkip(query.page, query.limit))
      .take(query.limit);

    const [items, total] = await builder.getManyAndCount();

    return {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async findOne(id: number, includeInactive = false): Promise<Product> {
    const product = await this.productsRepository.findOne({ where: { id } });

    if (!product || (!includeInactive && !product.isActive)) {
      throw new NotFoundException(`Product with id ${id} was not found`);
    }

    return product;
  }

  async create(dto: CreateProductDto): Promise<Product> {
    const existing = await this.productsRepository.findOne({ where: { sku: dto.sku } });
    if (existing) {
      throw new ConflictException(`A product with sku ${dto.sku} already exists`);
    }

    const product = this.productsRepository.create({
      sku: dto.sku,
      name: dto.name,
      description: dto.description ?? null,
      price: dto.price,
      stock: dto.stock,
      category: dto.category,
      rating: dto.rating ?? 0,
      isActive: dto.isActive ?? true,
    });

    return this.productsRepository.save(product);
  }

  async update(id: number, dto: UpdateProductDto): Promise<Product> {
    const product = await this.findOne(id, true);

    if (dto.sku && dto.sku !== product.sku) {
      const existing = await this.productsRepository.findOne({ where: { sku: dto.sku } });
      if (existing && existing.id !== id) {
        throw new ConflictException(`A product with sku ${dto.sku} already exists`);
      }
    }

    for (const [key, value] of Object.entries(dto)) {
      if (value !== undefined) {
        (product as unknown as Record<string, unknown>)[key] = value;
      }
    }

    return this.productsRepository.save(product);
  }

  async deactivate(id: number): Promise<Product> {
    const product = await this.findOne(id, true);
    product.isActive = false;
    return this.productsRepository.save(product);
  }
}
