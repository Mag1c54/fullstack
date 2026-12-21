import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AuditService } from '../audit/audit.service.js';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import { Roles } from '@app/common/common/decorators/roles.decorator.js';
import type { RequestWithContext } from '@app/common/common/interfaces/request-with-context.interface.js';
import { UserRole } from '../users/user-role.enum.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { QueryProductsDto } from './dto/query-products.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { toProductV2 } from './product-v2.mapper.js';
import { ProductsService } from './products.service.js';

@ApiTags('Products v2')
@Controller({ path: 'products', version: '2' })
export class ProductsV2Controller {
  constructor(
    private readonly productsService: ProductsService,
    private readonly auditService: AuditService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'List products (v2 response shape with computed fields)',
    description:
      'v2 returns `items` and `pagination` instead of v1 `data` and `meta`, and each product includes `inStock` and `priceFormatted`.',
  })
  @ApiOkResponse({ description: 'Products with v2 pagination metadata' })
  async findAll(@Query() query: QueryProductsDto) {
    const result = await this.productsService.findAll(query);
    return {
      items: result.items.map(toProductV2),
      pagination: result.meta,
    };
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Get a product by id (v2)' })
  @ApiOkResponse({ description: 'Product with computed v2 fields' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    const product = await this.productsService.findOne(id);
    return { item: toProductV2(product) };
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a product (v2)' })
  @ApiCreatedResponse({ description: 'Created product with computed v2 fields' })
  async create(@Body() dto: CreateProductDto, @Req() request: RequestWithContext) {
    const product = await this.productsService.create(dto);
    await this.auditService.log({
      action: 'product.created',
      actorId: request.user?.id,
      entityType: 'product',
      entityId: product.id,
      requestId: request.requestId,
      metadata: { sku: product.sku, price: product.price, version: 'v2' },
    });

    return { item: toProductV2(product) };
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update a product (v2)' })
  @ApiOkResponse({ description: 'Updated product with computed v2 fields' })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProductDto,
    @Req() request: RequestWithContext,
  ) {
    const product = await this.productsService.update(id, dto);
    await this.auditService.log({
      action: 'product.updated',
      actorId: request.user?.id,
      entityType: 'product',
      entityId: product.id,
      requestId: request.requestId,
      metadata: { fields: Object.keys(dto), version: 'v2' },
    });

    return { item: toProductV2(product) };
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Deactivate a product (v2, soft delete)' })
  @ApiOkResponse({ description: 'Deactivated product with computed v2 fields' })
  async remove(@Param('id', ParseIntPipe) id: number, @Req() request: RequestWithContext) {
    const product = await this.productsService.deactivate(id);
    await this.auditService.log({
      action: 'product.deactivated',
      actorId: request.user?.id,
      entityType: 'product',
      entityId: product.id,
      requestId: request.requestId,
      metadata: { sku: product.sku, version: 'v2' },
    });

    return { item: toProductV2(product) };
  }
}
