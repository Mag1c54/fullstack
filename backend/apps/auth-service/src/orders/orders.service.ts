import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { randomBytes } from 'node:crypto';
import type { AuthenticatedUser } from '@app/common/common/interfaces/authenticated-user.interface.js';
import {
  buildPaginationMeta,
  calculateSkip,
} from '@app/common/common/utils/pagination.js';
import type { PaginationMeta } from '@app/common/common/utils/pagination.js';
import { PaymentsService } from '../payments/payments.service.js';
import { Product } from '../products/product.entity.js';
import { User } from '../users/user.entity.js';
import { UserRole } from '../users/user-role.enum.js';
import type { CreateOrderDto } from './dto/create-order.dto.js';
import type { QueryOrdersDto } from './dto/query-orders.dto.js';
import type { UpdateOrderStatusDto } from './dto/update-order-status.dto.js';
import { OrderItem } from './order-item.entity.js';
import { Order } from './order.entity.js';
import { ORDER_STATUS_TRANSITIONS, OrderStatus } from './order-status.enum.js';

@Injectable()
export class OrdersService {
  private readonly logger = new Logger('Orders');

  constructor(
    @InjectRepository(Order)
    private readonly ordersRepository: Repository<Order>,
    private readonly dataSource: DataSource,
    private readonly paymentsService: PaymentsService,
  ) {}

  /**
   * Creates an order atomically: stock is checked and decremented, then the
   * order and its items are inserted. Any failure rolls the whole transaction
   * back, so stock can never leak from a failed order.
   */
  async create(userId: number, dto: CreateOrderDto): Promise<Order> {
    const orderId = await this.dataSource.transaction(async (manager) => {
      const user = await manager.findOne(User, { where: { id: userId } });
      if (!user || !user.isActive) {
        throw new BadRequestException(
          'The order user was not found or is inactive',
        );
      }

      const seenProductIds = new Set<number>();
      const items: OrderItem[] = [];
      let total = 0;

      for (const line of dto.items) {
        if (seenProductIds.has(line.productId)) {
          throw new BadRequestException(
            `Product ${line.productId} appears more than once in the order`,
          );
        }
        seenProductIds.add(line.productId);

        const product = await manager.findOne(Product, {
          where: { id: line.productId },
        });
        if (!product || !product.isActive) {
          throw new BadRequestException(
            `Product ${line.productId} is not available`,
          );
        }

        if (product.stock < line.quantity) {
          throw new BadRequestException(
            `Insufficient stock for product ${product.name}: requested ${line.quantity}, available ${product.stock}`,
          );
        }

        const updateResult = await manager
          .createQueryBuilder()
          .update(Product)
          .set({ stock: () => 'stock - :quantity' })
          .where('id = :productId AND stock >= :quantity', {
            productId: product.id,
            quantity: line.quantity,
          })
          .setParameter('quantity', line.quantity)
          .execute();

        if (!updateResult.affected) {
          throw new BadRequestException(
            `Insufficient stock for product ${product.name}: requested ${line.quantity}`,
          );
        }

        total += product.price * line.quantity;

        const item = manager.create(OrderItem, {
          product,
          productName: product.name,
          productSku: product.sku,
          quantity: line.quantity,
          unitPrice: product.price,
        });
        items.push(item);
      }

      const order = manager.create(Order, {
        orderNumber: this.generateOrderNumber(),
        user,
        status: OrderStatus.PENDING,
        total: Math.round(total * 100) / 100,
        shippingAddress: dto.shippingAddress,
        notes: dto.notes ?? null,
        items,
      });

      for (const item of items) {
        item.order = order;
      }

      const saved = await manager.getRepository(Order).save(order);
      this.logger.log(
        JSON.stringify({
          event: 'order.created',
          orderId: saved.id,
          userId,
          total: order.total,
          itemCount: items.length,
        }),
      );

      return saved.id;
    });

    return this.findOrderByIdOrFail(orderId);
  }

  async findAll(
    query: QueryOrdersDto,
    actor: AuthenticatedUser,
  ): Promise<{ items: Order[]; meta: PaginationMeta }> {
    const builder = this.ordersRepository
      .createQueryBuilder('order')
      .leftJoinAndSelect('order.user', 'user')
      .leftJoinAndSelect('order.items', 'item')
      .leftJoinAndSelect('item.product', 'product');

    const effectiveUserId =
      actor.role === UserRole.USER ? actor.id : query.userId;
    if (effectiveUserId !== undefined) {
      builder.andWhere('user.id = :userId', { userId: effectiveUserId });
    }

    if (query.status) {
      builder.andWhere('order.status = :status', { status: query.status });
    }

    if (query.dateFrom) {
      builder.andWhere('order.createdAt >= :dateFrom', {
        dateFrom: query.dateFrom,
      });
    }

    if (query.dateTo) {
      builder.andWhere('order.createdAt <= :dateTo', { dateTo: query.dateTo });
    }

    if (query.search) {
      builder.andWhere(
        '(order.orderNumber ILIKE :search OR user.email ILIKE :search OR user.name ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    builder
      .orderBy(
        `order.${query.sortBy}`,
        query.order.toUpperCase() as 'ASC' | 'DESC',
      )
      .skip(calculateSkip(query.page, query.limit))
      .take(query.limit);

    const [items, total] = await builder.getManyAndCount();

    return {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async findOne(id: number, actor: AuthenticatedUser): Promise<Order> {
    const order = await this.findOrderByIdOrFail(id);
    const ownerId = order.user?.id ?? order.userId;

    if (actor.role === UserRole.USER && ownerId !== actor.id) {
      // Not revealing whether someone else's order exists.
      throw new NotFoundException(`Order with id ${id} was not found`);
    }

    return order;
  }

  async updateStatus(
    id: number,
    dto: UpdateOrderStatusDto,
    actor: AuthenticatedUser,
  ): Promise<Order> {
    if (actor.role === UserRole.USER) {
      throw new ForbiddenException(
        'Only admins and managers can change order status',
      );
    }

    await this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!order) {
        throw new NotFoundException(`Order with id ${id} was not found`);
      }

      await this.applyStatusChange(manager, order, dto.status);
    });

    if (dto.status === OrderStatus.CANCELLED) {
      await this.paymentsService.handleOrderCancelled(id);
    }
    return this.findOrderByIdOrFail(id);
  }

  /**
   * Cancels an order and restores stock in one transaction. Users can cancel
   * their own pending/paid orders; admins and managers can cancel any
   * cancellable order.
   */
  async cancel(id: number, actor: AuthenticatedUser): Promise<Order> {
    await this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!order) {
        throw new NotFoundException(`Order with id ${id} was not found`);
      }

      if (actor.role === UserRole.USER && order.userId !== actor.id) {
        throw new NotFoundException(`Order with id ${id} was not found`);
      }

      if (order.status === OrderStatus.CANCELLED) {
        return;
      }

      if (
        !ORDER_STATUS_TRANSITIONS[order.status].includes(OrderStatus.CANCELLED)
      ) {
        throw new ConflictException(
          `An order in status ${order.status} cannot be cancelled`,
        );
      }

      await this.applyStatusChange(manager, order, OrderStatus.CANCELLED);
    });

    await this.paymentsService.handleOrderCancelled(id);
    return this.findOrderByIdOrFail(id);
  }

  private async applyStatusChange(
    manager: EntityManager,
    order: Order,
    targetStatus: OrderStatus,
  ): Promise<void> {
    if (order.status === targetStatus) {
      return;
    }

    if (!ORDER_STATUS_TRANSITIONS[order.status].includes(targetStatus)) {
      throw new ConflictException(
        `Cannot change order status from ${order.status} to ${targetStatus}`,
      );
    }

    if (targetStatus === OrderStatus.CANCELLED) {
      const items = await manager.find(OrderItem, {
        where: { order: { id: order.id } },
        relations: { product: true },
      });

      for (const item of items) {
        await manager
          .createQueryBuilder()
          .update(Product)
          .set({ stock: () => 'stock + :quantity' })
          .where('id = :productId', { productId: item.product.id })
          .setParameter('quantity', item.quantity)
          .execute();
      }

      this.logger.log(
        JSON.stringify({
          event: 'order.cancelled',
          orderId: order.id,
          itemCount: items.length,
        }),
      );
    }

    order.status = targetStatus;
    await manager.save(order);
  }

  private async findOrderByIdOrFail(id: number): Promise<Order> {
    const order = await this.ordersRepository
      .createQueryBuilder('order')
      .leftJoinAndSelect('order.user', 'user')
      .leftJoinAndSelect('order.items', 'item')
      .leftJoinAndSelect('item.product', 'product')
      .where('order.id = :id', { id })
      .getOne();

    if (!order) {
      throw new NotFoundException(`Order with id ${id} was not found`);
    }

    return order;
  }

  private generateOrderNumber(): string {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return `ORD-${date}-${randomBytes(3).toString('hex').toUpperCase()}`;
  }
}
