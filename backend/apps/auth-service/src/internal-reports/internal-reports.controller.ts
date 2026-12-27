import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  Query,
  UnauthorizedException,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Repository } from 'typeorm';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import { timingSafeStringEqual } from '@app/common/common/security/constant-time.js';
import { AuditLog } from '../audit/audit-log.entity.js';
import { Order } from '../orders/order.entity.js';
import { Payment } from '../payments/payment.entity.js';
import { Product } from '../products/product.entity.js';
import { User } from '../users/user.entity.js';

function parseLimit(raw: string | undefined): number {
  const parsed = Number(raw ?? 1000);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return 1000;
  }
  return Math.min(Math.floor(parsed), 10_000);
}

function parseCursor(raw: string | undefined): number | null {
  if (!raw) {
    return null;
  }
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function parseDate(raw: string | undefined, field: string): string | null {
  if (!raw) {
    return null;
  }
  if (Number.isNaN(Date.parse(raw))) {
    throw new BadRequestException(`${field} must be a valid ISO date`);
  }
  return raw;
}

@ApiTags('Internal Reports')
@Controller({ path: 'internal/reports', version: VERSION_NEUTRAL })
export class InternalReportsController {
  constructor(
    @InjectRepository(Order)
    private readonly ordersRepository: Repository<Order>,
    @InjectRepository(Product)
    private readonly productsRepository: Repository<Product>,
    @InjectRepository(Payment)
    private readonly paymentsRepository: Repository<Payment>,
    @InjectRepository(AuditLog)
    private readonly auditRepository: Repository<AuditLog>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly configService: ConfigService,
  ) {}

  private assertInternalToken(token: string | undefined): void {
    const expected = this.configService.getOrThrow<string>(
      'security.internalApiKey',
    );
    if (!expected || !timingSafeStringEqual(token, expected)) {
      throw new UnauthorizedException('Invalid internal token');
    }
  }

  @Public()
  @Get('orders')
  @ApiOperation({
    summary: 'Orders rows for report generation (service-to-service)',
  })
  async orders(
    @Headers('x-internal-token') token: string | undefined,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('userId') userIdRaw?: string,
    @Query('status') status?: string,
    @Query('cursor') cursorRaw?: string,
    @Query('limit') limitRaw?: string,
  ) {
    this.assertInternalToken(token);
    const limit = parseLimit(limitRaw);
    const cursor = parseCursor(cursorRaw);
    const builder = this.ordersRepository
      .createQueryBuilder('o')
      .leftJoin(User, 'u', 'u.id = o.user_id')
      .select('o.id', 'id')
      .addSelect('o.order_number', 'orderNumber')
      .addSelect('o.status', 'status')
      .addSelect('o.total', 'total')
      .addSelect('o.shipping_address', 'shippingAddress')
      .addSelect('u.name', 'userName')
      .addSelect('u.email', 'userEmail')
      .addSelect('o.createdAt', 'createdAt')
      .orderBy('o.id', 'ASC')
      .take(limit);
    if (cursor) builder.andWhere('o.id > :cursor', { cursor });
    const from = parseDate(dateFrom, 'dateFrom');
    if (from) builder.andWhere('o.createdAt >= :from', { from });
    const to = parseDate(dateTo, 'dateTo');
    if (to) builder.andWhere('o.createdAt <= :to', { to });
    if (status) builder.andWhere('o.status = :status', { status });
    if (userIdRaw) {
      const userId = Number(userIdRaw);
      if (Number.isInteger(userId) && userId > 0) {
        builder.andWhere('o.user_id = :userId', { userId });
      }
    }
    const rows = await builder.getRawMany<Record<string, unknown>>();
    const items = rows.map((row) => ({
      ...row,
      id: Number(row.id),
      total: Number(row.total),
    }));
    const nextCursor =
      items.length === limit ? String(items[items.length - 1]?.id ?? '') : null;
    return { data: items, nextCursor: nextCursor || null };
  }

  @Public()
  @Get('products')
  @ApiOperation({
    summary: 'Products rows for report generation (service-to-service)',
  })
  async products(
    @Headers('x-internal-token') token: string | undefined,
    @Query('category') category?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('cursor') cursorRaw?: string,
    @Query('limit') limitRaw?: string,
  ) {
    this.assertInternalToken(token);
    const limit = parseLimit(limitRaw);
    const cursor = parseCursor(cursorRaw);
    const builder = this.productsRepository
      .createQueryBuilder('p')
      .select('p.id', 'id')
      .addSelect('p.sku', 'sku')
      .addSelect('p.name', 'name')
      .addSelect('p.category', 'category')
      .addSelect('p.price', 'price')
      .addSelect('p.stock', 'stock')
      .addSelect('p.rating', 'rating')
      .addSelect('p.isActive', 'isActive')
      .addSelect('p.createdAt', 'createdAt')
      .orderBy('p.id', 'ASC')
      .take(limit);
    if (cursor) builder.andWhere('p.id > :cursor', { cursor });
    if (category) builder.andWhere('p.category = :category', { category });
    const from = parseDate(dateFrom, 'dateFrom');
    if (from) builder.andWhere('p.createdAt >= :from', { from });
    const to = parseDate(dateTo, 'dateTo');
    if (to) builder.andWhere('p.createdAt <= :to', { to });
    const rows = await builder.getRawMany<Record<string, unknown>>();
    const items = rows.map((row) => ({
      ...row,
      id: Number(row.id),
      price: Number(row.price),
      stock: Number(row.stock),
      rating: Number(row.rating),
      isActive: Boolean(row.isActive),
    }));
    const nextCursor =
      items.length === limit ? String(items[items.length - 1]?.id ?? '') : null;
    return { data: items, nextCursor: nextCursor || null };
  }

  @Public()
  @Get('payments')
  @ApiOperation({
    summary: 'Payments rows for report generation (service-to-service)',
  })
  async payments(
    @Headers('x-internal-token') token: string | undefined,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('status') status?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limitRaw?: string,
  ) {
    this.assertInternalToken(token);
    const limit = parseLimit(limitRaw);
    const builder = this.paymentsRepository
      .createQueryBuilder('p')
      .select('p.id', 'id')
      .addSelect('p.order_id', 'orderId')
      .addSelect('p.user_id', 'userId')
      .addSelect('p.provider', 'provider')
      .addSelect('p.amount_minor', 'amountMinor')
      .addSelect('p.currency', 'currency')
      .addSelect('p.status', 'status')
      .addSelect('p.createdAt', 'createdAt')
      .addSelect('p.paid_at', 'paidAt')
      .orderBy('p.createdAt', 'ASC')
      .addOrderBy('p.id', 'ASC')
      .take(limit);
    const from = parseDate(dateFrom, 'dateFrom');
    if (from) builder.andWhere('p.createdAt >= :from', { from });
    const to = parseDate(dateTo, 'dateTo');
    if (to) builder.andWhere('p.createdAt <= :to', { to });
    if (status) builder.andWhere('p.status = :status', { status });
    if (cursor) {
      const separator = cursor.lastIndexOf('|');
      if (separator <= 0) {
        throw new BadRequestException('cursor is invalid');
      }
      const cursorCreatedAt = cursor.slice(0, separator);
      const cursorId = cursor.slice(separator + 1);
      if (Number.isNaN(Date.parse(cursorCreatedAt)) || !cursorId) {
        throw new BadRequestException('cursor is invalid');
      }
      builder.andWhere('(p.createdAt, p.id) > (:cursorCreatedAt, :cursorId)', {
        cursorCreatedAt,
        cursorId,
      });
    }
    const rows = await builder.getRawMany<Record<string, unknown>>();
    const items = rows.map((row) => ({
      ...row,
      orderId: Number(row.orderId),
      userId: Number(row.userId),
      amountMinor: Number(row.amountMinor),
    }));
    const last = items[items.length - 1] as Record<string, unknown> | undefined;
    const nextCursor =
      items.length === limit && last
        ? `${new Date(last.createdAt as string | Date).toISOString()}|${String(last.id)}`
        : null;
    return { data: items, nextCursor };
  }

  @Public()
  @Get('audit')
  @ApiOperation({
    summary: 'Audit rows for report generation (service-to-service)',
  })
  async audit(
    @Headers('x-internal-token') token: string | undefined,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('action') action?: string,
    @Query('cursor') cursorRaw?: string,
    @Query('limit') limitRaw?: string,
  ) {
    this.assertInternalToken(token);
    const limit = parseLimit(limitRaw);
    const cursor = parseCursor(cursorRaw);
    const builder = this.auditRepository
      .createQueryBuilder('a')
      .select('a.id', 'id')
      .addSelect('a.action', 'action')
      .addSelect('a.actorId', 'actorId')
      .addSelect('a.entityType', 'entityType')
      .addSelect('a.entityId', 'entityId')
      .addSelect('a.createdAt', 'createdAt')
      .orderBy('a.id', 'ASC')
      .take(limit);
    if (cursor) builder.andWhere('a.id > :cursor', { cursor });
    const from = parseDate(dateFrom, 'dateFrom');
    if (from) builder.andWhere('a.createdAt >= :from', { from });
    const to = parseDate(dateTo, 'dateTo');
    if (to) builder.andWhere('a.createdAt <= :to', { to });
    if (action) builder.andWhere('a.action = :action', { action });
    const rows = await builder.getRawMany<Record<string, unknown>>();
    const items = rows.map((row) => ({
      ...row,
      id: Number(row.id),
      actorId: row.actorId === null ? null : Number(row.actorId),
    }));
    const nextCursor =
      items.length === limit ? String(items[items.length - 1]?.id ?? '') : null;
    return { data: items, nextCursor: nextCursor || null };
  }

  @Public()
  @Get('users')
  @ApiOperation({
    summary: 'Users rows for report generation (service-to-service)',
  })
  async users(
    @Headers('x-internal-token') token: string | undefined,
    @Query('role') role?: string,
    @Query('cursor') cursorRaw?: string,
    @Query('limit') limitRaw?: string,
  ) {
    this.assertInternalToken(token);
    const limit = parseLimit(limitRaw);
    const cursor = parseCursor(cursorRaw);
    const builder = this.usersRepository
      .createQueryBuilder('u')
      .select('u.id', 'id')
      .addSelect('u.name', 'name')
      .addSelect('u.email', 'email')
      .addSelect('u.role', 'role')
      .addSelect('u.isActive', 'isActive')
      .addSelect('u.phone', 'phone')
      .addSelect('u.createdAt', 'createdAt')
      .orderBy('u.id', 'ASC')
      .take(limit);
    if (cursor) builder.andWhere('u.id > :cursor', { cursor });
    if (role) builder.andWhere('u.role = :role', { role });
    const rows = await builder.getRawMany<Record<string, unknown>>();
    const items = rows.map((row) => ({
      ...row,
      id: Number(row.id),
      isActive: Boolean(row.isActive),
    }));
    const nextCursor =
      items.length === limit ? String(items[items.length - 1]?.id ?? '') : null;
    return { data: items, nextCursor: nextCursor || null };
  }
}
