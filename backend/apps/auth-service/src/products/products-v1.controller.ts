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
import { ProductsService } from './products.service.js';

@ApiTags('Products v1')
@Controller({ path: 'products', version: '1' })
export class ProductsV1Controller {
  constructor(
    private readonly productsService: ProductsService,
    private readonly auditService: AuditService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'List products (pagination, filtering, search, sorting)' })
  @ApiOkResponse({ description: 'Products with pagination metadata' })
  async findAll(@Query() query: QueryProductsDto) {
    const result = await this.productsService.findAll(query);
    return { data: result.items, meta: result.meta };
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Get a product by id' })
  @ApiOkResponse({ description: 'Product details' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return { data: await this.productsService.findOne(id) };
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a product (admin or manager)' })
  @ApiCreatedResponse({ description: 'Created product' })
  async create(@Body() dto: CreateProductDto, @Req() request: RequestWithContext) {
    const product = await this.productsService.create(dto);
    await this.auditService.log({
      action: 'product.created',
      actorId: request.user?.id,
      entityType: 'product',
      entityId: product.id,
      requestId: request.requestId,
      metadata: { sku: product.sku, price: product.price },
    });

    return { data: product };
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update a product (admin or manager)' })
  @ApiOkResponse({ description: 'Updated product' })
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
      metadata: { fields: Object.keys(dto) },
    });

    return { data: product };
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Deactivate a product (admin or manager, soft delete)' })
  @ApiOkResponse({ description: 'Deactivated product' })
  async remove(@Param('id', ParseIntPipe) id: number, @Req() request: RequestWithContext) {
    const product = await this.productsService.deactivate(id);
    await this.auditService.log({
      action: 'product.deactivated',
      actorId: request.user?.id,
      entityType: 'product',
      entityId: product.id,
      requestId: request.requestId,
      metadata: { sku: product.sku },
    });

    return { data: product };
  }
}
