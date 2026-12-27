import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@app/common/common/decorators/current-user.decorator.js';
import { Roles } from '@app/common/common/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '@app/common/common/interfaces/authenticated-user.interface.js';
import { UserRole } from '../users/user-role.enum.js';
import {
  CreatePaymentDto,
  QueryPaymentsDto,
  RefundPaymentDto,
} from './dto/payments.dto.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('Payments')
@ApiBearerAuth()
@Controller({ path: 'payments', version: '1' })
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a payment for a pending order' })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreatePaymentDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return {
      data: await this.paymentsService.create(
        actor.id,
        dto.orderId,
        idempotencyKey,
      ),
    };
  }

  @Get()
  @ApiOperation({ summary: 'List payments (users see their own)' })
  async findAll(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: QueryPaymentsDto,
  ) {
    const result = await this.paymentsService.findAll(query, actor);
    return { data: result.items, meta: result.meta };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a payment by id' })
  async findOne(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return { data: await this.paymentsService.findOne(id, actor) };
  }

  @Post(':id/refund')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Refund a succeeded payment (admin/manager)' })
  async refund(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RefundPaymentDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return {
      data: await this.paymentsService.refund(id, dto, idempotencyKey),
    };
  }

  @Post(':id/mock/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm a mock payment (development only)' })
  async confirmMock(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return {
      data: await this.paymentsService.confirmMockPayment(id, actor),
    };
  }
}
