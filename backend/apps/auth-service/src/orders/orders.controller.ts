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
import { CurrentUser } from '@app/common/common/decorators/current-user.decorator.js';
import { Roles } from '@app/common/common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '@app/common/common/interfaces/authenticated-user.interface.js';
import type { RequestWithContext } from '@app/common/common/interfaces/request-with-context.interface.js';
import { UserRole } from '../users/user-role.enum.js';
import { CreateOrderDto } from './dto/create-order.dto.js';
import { QueryOrdersDto } from './dto/query-orders.dto.js';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto.js';
import { OrdersService } from './orders.service.js';

@ApiTags('Orders')
@ApiBearerAuth()
@Controller({ path: 'orders', version: '1' })
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'List orders (users see their own; admins/managers see all)',
    description:
      'Supports pagination, status/user/date filtering, search by order number or customer, and sorting.',
  })
  @ApiOkResponse({ description: 'Paginated orders' })
  async findAll(
    @Query() query: QueryOrdersDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const result = await this.ordersService.findAll(query, actor);
    return { data: result.items, meta: result.meta };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get an order by id' })
  @ApiOkResponse({ description: 'Order details' })
  async findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return { data: await this.ordersService.findOne(id, actor) };
  }

  @Post()
  @ApiOperation({ summary: 'Create an order (atomic stock decrement)' })
  @ApiCreatedResponse({ description: 'Created order' })
  async create(
    @Body() dto: CreateOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithContext,
  ) {
    const order = await this.ordersService.create(actor.id, dto);
    await this.auditService.log({
      action: 'order.created',
      actorId: actor.id,
      entityType: 'order',
      entityId: order.id,
      requestId: request.requestId,
      metadata: { total: order.total, itemCount: order.items.length },
    });

    return { data: order };
  }

  @Patch(':id/status')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Change order status (admin or manager)' })
  @ApiOkResponse({ description: 'Updated order' })
  async updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateOrderStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithContext,
  ) {
    const order = await this.ordersService.updateStatus(id, dto, actor);
    await this.auditService.log({
      action: 'order.status_changed',
      actorId: actor.id,
      entityType: 'order',
      entityId: id,
      requestId: request.requestId,
      metadata: { status: order.status },
    });

    return { data: order };
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Cancel an order and restore stock',
    description:
      'Users can cancel their own pending/paid orders; admins and managers can cancel any cancellable order.',
  })
  @ApiOkResponse({ description: 'Cancelled order' })
  async cancel(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() request: RequestWithContext,
  ) {
    const order = await this.ordersService.cancel(id, actor);
    await this.auditService.log({
      action: 'order.cancelled',
      actorId: actor.id,
      entityType: 'order',
      entityId: id,
      requestId: request.requestId,
    });

    return { data: order };
  }
}
