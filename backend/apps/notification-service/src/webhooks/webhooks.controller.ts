import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { PaginationQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import { requireRole } from '../common/trusted-request.js';
import {
  CreateWebhookEndpointDto,
  QueryWebhookDeliveriesDto,
  UpdateWebhookEndpointDto,
} from './dto/webhooks.dto.js';
import { WebhooksService } from './webhooks.service.js';

@ApiTags('Webhooks')
@Controller({ path: 'webhooks', version: '1' })
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

  @Get('endpoints')
  @ApiOperation({ summary: 'List webhook endpoints (admin)' })
  async listEndpoints(
    @Req() request: Request,
    @Query() query: PaginationQueryDto,
  ) {
    requireRole(request, ['admin']);
    const result = await this.webhooksService.listEndpoints(query);
    return { data: result.items, meta: result.meta };
  }

  @Post('endpoints')
  @ApiOperation({ summary: 'Create a webhook endpoint (secret returned once)' })
  async createEndpoint(
    @Req() request: Request,
    @Body() dto: CreateWebhookEndpointDto,
  ) {
    const userId = requireRole(request, ['admin']);
    return {
      data: await this.webhooksService.createEndpoint(dto, userId),
    };
  }

  @Get('endpoints/:id')
  @ApiOperation({ summary: 'Get a webhook endpoint (admin)' })
  async getEndpoint(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    requireRole(request, ['admin']);
    return { data: await this.webhooksService.getEndpoint(id) };
  }

  @Patch('endpoints/:id')
  @ApiOperation({ summary: 'Update a webhook endpoint (admin)' })
  async updateEndpoint(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWebhookEndpointDto,
  ) {
    requireRole(request, ['admin']);
    return { data: await this.webhooksService.updateEndpoint(id, dto) };
  }

  @Delete('endpoints/:id')
  @ApiOperation({ summary: 'Delete a webhook endpoint (admin)' })
  async deleteEndpoint(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    requireRole(request, ['admin']);
    return { data: await this.webhooksService.deleteEndpoint(id) };
  }

  @Post('endpoints/:id/test')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Queue a test webhook delivery (admin)' })
  async testEndpoint(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    requireRole(request, ['admin']);
    return { data: await this.webhooksService.testEndpoint(id) };
  }

  @Post('endpoints/:id/rotate-secret')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rotate endpoint secret with overlap window (admin)',
  })
  async rotateSecret(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    requireRole(request, ['admin']);
    return { data: await this.webhooksService.rotateSecret(id) };
  }

  @Get('deliveries')
  @ApiOperation({ summary: 'List webhook deliveries (admin)' })
  async listDeliveries(
    @Req() request: Request,
    @Query() query: QueryWebhookDeliveriesDto,
  ) {
    requireRole(request, ['admin']);
    const result = await this.webhooksService.listDeliveries(query);
    return { data: result.items, meta: result.meta };
  }

  @Get('deliveries/:id')
  @ApiOperation({ summary: 'Get webhook delivery with attempts (admin)' })
  async getDelivery(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    requireRole(request, ['admin']);
    return { data: await this.webhooksService.getDelivery(id) };
  }

  @Post('deliveries/:id/retry')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Retry a webhook delivery (admin)' })
  async retryDelivery(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    requireRole(request, ['admin']);
    return { data: await this.webhooksService.retryDelivery(id) };
  }

  @Get('events')
  @ApiOperation({
    summary: 'List webhook event catalog and recent events (admin)',
  })
  async listEvents(@Req() request: Request) {
    requireRole(request, ['admin']);
    return { data: await this.webhooksService.listEvents() };
  }
}
