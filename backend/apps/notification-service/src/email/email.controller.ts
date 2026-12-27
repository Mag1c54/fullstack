import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import { PaginationQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import type { Request } from 'express';
import { requireRole } from '../common/trusted-request.js';
import { CreateEmailTemplateDto } from './dto/create-email-template.dto.js';
import {
  AddEmailSuppressionDto,
  CreateEmailCampaignDto,
  EmailWebhookDto,
  QueryEmailDeliveriesDto,
  TestEmailDto,
} from './dto/email-campaign.dto.js';
import { UpdateEmailTemplateDto } from './dto/update-email-template.dto.js';
import { EmailService } from './email.service.js';

@ApiTags('Email')
@Controller({ path: 'email', version: '1' })
export class EmailController {
  constructor(private readonly emailService: EmailService) {}

  @Get('templates')
  @ApiOperation({ summary: 'List email templates (admin/manager)' })
  async listTemplates(
    @Req() request: Request,
    @Query() query: PaginationQueryDto,
  ) {
    requireRole(request, ['admin', 'manager']);
    const result = await this.emailService.listTemplates(query);
    return { data: result.items, meta: result.meta };
  }

  @Post('templates')
  @ApiOperation({ summary: 'Create an email template' })
  async createTemplate(
    @Req() request: Request,
    @Body() dto: CreateEmailTemplateDto,
  ) {
    requireRole(request, ['admin', 'manager']);
    return { data: await this.emailService.createTemplate(dto) };
  }

  @Patch('templates/:id')
  @ApiOperation({ summary: 'Update an email template' })
  async updateTemplate(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEmailTemplateDto,
  ) {
    requireRole(request, ['admin', 'manager']);
    return { data: await this.emailService.updateTemplate(id, dto) };
  }

  @Delete('templates/:id')
  @ApiOperation({ summary: 'Delete an email template' })
  async deleteTemplate(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    requireRole(request, ['admin', 'manager']);
    return { data: await this.emailService.deleteTemplate(id) };
  }

  @Get('campaigns')
  @ApiOperation({ summary: 'List email campaigns' })
  async listCampaigns(
    @Req() request: Request,
    @Query() query: PaginationQueryDto,
  ) {
    requireRole(request, ['admin', 'manager']);
    const result = await this.emailService.listCampaigns(query);
    return { data: result.items, meta: result.meta };
  }

  @Post('campaigns')
  @ApiOperation({ summary: 'Create an email campaign' })
  async createCampaign(
    @Req() request: Request,
    @Body() dto: CreateEmailCampaignDto,
  ) {
    const userId = requireRole(request, ['admin', 'manager']);
    return { data: await this.emailService.createCampaign(dto, userId) };
  }

  @Delete('campaigns/:id')
  @ApiOperation({ summary: 'Delete an email campaign' })
  async deleteCampaign(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    requireRole(request, ['admin', 'manager']);
    return { data: await this.emailService.deleteCampaign(id) };
  }

  @Post('campaigns/:id/test')
  @ApiOperation({ summary: 'Send a test email for a campaign' })
  async testCampaign(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TestEmailDto,
  ) {
    const userId = requireRole(request, ['admin', 'manager']);
    return { data: await this.emailService.testCampaign(id, dto, userId) };
  }

  @Post('campaigns/:id/send')
  @ApiOperation({ summary: 'Queue campaign deliveries (idempotent)' })
  async sendCampaign(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    requireRole(request, ['admin', 'manager']);
    return { data: await this.emailService.sendCampaign(id) };
  }

  @Post('campaigns/:id/cancel')
  @ApiOperation({ summary: 'Cancel a campaign' })
  async cancelCampaign(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    requireRole(request, ['admin', 'manager']);
    return { data: await this.emailService.cancelCampaign(id) };
  }

  @Get('campaigns/:id/deliveries')
  @ApiOperation({ summary: 'List campaign deliveries' })
  async campaignDeliveries(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: QueryEmailDeliveriesDto,
  ) {
    requireRole(request, ['admin', 'manager']);
    const result = await this.emailService.listCampaignDeliveries(id, query);
    return { data: result.items, meta: result.meta };
  }

  @Get('suppressions')
  @ApiOperation({ summary: 'List email suppressions' })
  async listSuppressions(
    @Req() request: Request,
    @Query() query: PaginationQueryDto,
  ) {
    requireRole(request, ['admin', 'manager']);
    const result = await this.emailService.listSuppressions(query);
    return { data: result.items, meta: result.meta };
  }

  @Post('suppressions')
  @ApiOperation({ summary: 'Add email to suppression list' })
  async addSuppression(
    @Req() request: Request,
    @Body() dto: AddEmailSuppressionDto,
  ) {
    requireRole(request, ['admin', 'manager']);
    return {
      data: await this.emailService.addSuppression(
        dto.email,
        dto.reason ?? 'unsubscribed',
        dto.source ?? 'admin',
      ),
    };
  }

  @Delete('suppressions/:id')
  @ApiOperation({ summary: 'Remove email from suppression list' })
  async deleteSuppression(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    requireRole(request, ['admin', 'manager']);
    return { data: await this.emailService.deleteSuppression(id) };
  }

  @Public()
  @Get('unsubscribe')
  @ApiOperation({
    summary: 'Validate signed unsubscribe token (no state change)',
  })
  async unsubscribeGet(@Query('token') token: string) {
    const email = this.emailService.previewUnsubscribeToken(token ?? '');
    return { data: { valid: true as const, email } };
  }

  @Public()
  @Post('unsubscribe')
  @ApiOperation({
    summary: 'Unsubscribe via signed token (RFC 8058 one-click)',
  })
  async unsubscribePost(
    @Query('token') queryToken: string | undefined,
    @Req() request: Request,
  ) {
    const body = request.body as { token?: unknown } | undefined;
    const bodyToken = typeof body?.token === 'string' ? body.token : undefined;
    const token = (queryToken ?? bodyToken ?? '').trim();
    if (!token) {
      throw new BadRequestException('Unsubscribe token is required');
    }
    const email = await this.emailService.unsubscribeWithToken(token);
    return { data: { unsubscribed: true, email } };
  }

  @Public()
  @Post('webhooks/:provider')
  @ApiOperation({ summary: 'Incoming email provider webhook' })
  async webhook(
    @Param('provider') provider: string,
    @Headers('x-email-webhook-signature') signature: string | undefined,
    @Body() dto: EmailWebhookDto,
    @Req() request: Request & { rawBody?: Buffer },
  ) {
    if (!request.rawBody?.length) {
      throw new BadRequestException('Raw request body is required');
    }
    const rawBody = request.rawBody.toString('utf8');
    return {
      data: await this.emailService.handleProviderWebhook(
        provider,
        rawBody,
        signature,
        dto,
      ),
    };
  }
}
