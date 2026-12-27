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
import type { Request } from 'express';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import { PaginationQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import { requireRole } from '../common/trusted-request.js';
import {
  AddSmsOptOutDto,
  CreateSmsCampaignDto,
  CreateSmsTemplateDto,
  SmsWebhookDto,
  TestSmsDto,
  UpdateSmsTemplateDto,
} from './dto/sms.dto.js';
import { SmsService } from './sms.service.js';

@ApiTags('SMS')
@Controller({ path: 'sms', version: '1' })
export class SmsController {
  constructor(private readonly smsService: SmsService) {}

  @Get('templates')
  @ApiOperation({ summary: 'List SMS templates (admin/manager)' })
  async listTemplates(
    @Req() request: Request,
    @Query() query: PaginationQueryDto,
  ) {
    requireRole(request, ['admin', 'manager']);
    const result = await this.smsService.listTemplates(query);
    return { data: result.items, meta: result.meta };
  }

  @Post('templates')
  @ApiOperation({ summary: 'Create an SMS template' })
  async createTemplate(
    @Req() request: Request,
    @Body() dto: CreateSmsTemplateDto,
  ) {
    requireRole(request, ['admin', 'manager']);
    return { data: await this.smsService.createTemplate(dto) };
  }

  @Patch('templates/:id')
  @ApiOperation({ summary: 'Update an SMS template' })
  async updateTemplate(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSmsTemplateDto,
  ) {
    requireRole(request, ['admin', 'manager']);
    return { data: await this.smsService.updateTemplate(id, dto) };
  }

  @Delete('templates/:id')
  @ApiOperation({ summary: 'Delete an SMS template' })
  async deleteTemplate(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    requireRole(request, ['admin', 'manager']);
    return { data: await this.smsService.deleteTemplate(id) };
  }

  @Get('campaigns')
  @ApiOperation({ summary: 'List SMS campaigns' })
  async listCampaigns(
    @Req() request: Request,
    @Query() query: PaginationQueryDto,
  ) {
    requireRole(request, ['admin', 'manager']);
    const result = await this.smsService.listCampaigns(query);
    return { data: result.items, meta: result.meta };
  }

  @Post('campaigns')
  @ApiOperation({ summary: 'Create an SMS campaign' })
  async createCampaign(
    @Req() request: Request,
    @Body() dto: CreateSmsCampaignDto,
  ) {
    const userId = requireRole(request, ['admin', 'manager']);
    return { data: await this.smsService.createCampaign(dto, userId) };
  }

  @Delete('campaigns/:id')
  @ApiOperation({ summary: 'Delete an SMS campaign' })
  async deleteCampaign(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    requireRole(request, ['admin', 'manager']);
    return { data: await this.smsService.deleteCampaign(id) };
  }

  @Post('campaigns/:id/test')
  @ApiOperation({ summary: 'Send a test SMS for a campaign' })
  async testCampaign(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TestSmsDto,
  ) {
    const userId = requireRole(request, ['admin', 'manager']);
    return { data: await this.smsService.testCampaign(id, dto, userId) };
  }

  @Post('campaigns/:id/send')
  @ApiOperation({ summary: 'Queue SMS campaign deliveries (idempotent)' })
  async sendCampaign(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    requireRole(request, ['admin', 'manager']);
    return { data: await this.smsService.sendCampaign(id) };
  }

  @Post('campaigns/:id/cancel')
  @ApiOperation({ summary: 'Cancel an SMS campaign' })
  async cancelCampaign(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    requireRole(request, ['admin', 'manager']);
    return { data: await this.smsService.cancelCampaign(id) };
  }

  @Get('campaigns/:id/messages')
  @ApiOperation({ summary: 'List SMS campaign deliveries' })
  async campaignMessages(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationQueryDto,
  ) {
    requireRole(request, ['admin', 'manager']);
    const result = await this.smsService.listCampaignMessages(id, query);
    return { data: result.items, meta: result.meta };
  }

  @Get('messages')
  @ApiOperation({ summary: 'List SMS messages' })
  async listMessages(
    @Req() request: Request,
    @Query() query: PaginationQueryDto,
  ) {
    requireRole(request, ['admin', 'manager']);
    const result = await this.smsService.listMessages(query);
    return { data: result.items, meta: result.meta };
  }

  @Get('opt-outs')
  @ApiOperation({ summary: 'List SMS opt-outs' })
  async listOptOuts(
    @Req() request: Request,
    @Query() query: PaginationQueryDto,
  ) {
    requireRole(request, ['admin', 'manager']);
    const result = await this.smsService.listOptOuts(query);
    return { data: result.items, meta: result.meta };
  }

  @Post('opt-outs')
  @ApiOperation({ summary: 'Add phone number to opt-out list' })
  async addOptOut(@Req() request: Request, @Body() dto: AddSmsOptOutDto) {
    requireRole(request, ['admin', 'manager']);
    return {
      data: await this.smsService.addOptOut(dto.phone, dto.source ?? 'admin'),
    };
  }

  @Delete('opt-outs/:id')
  @ApiOperation({ summary: 'Remove phone number from opt-out list' })
  async deleteOptOut(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    requireRole(request, ['admin', 'manager']);
    return { data: await this.smsService.deleteOptOut(id) };
  }

  @Public()
  @Post('webhooks/:provider')
  @ApiOperation({ summary: 'Incoming SMS provider webhook' })
  async webhook(
    @Param('provider') provider: string,
    @Headers('x-sms-webhook-signature') signature: string | undefined,
    @Body() dto: SmsWebhookDto,
    @Req() request: Request & { rawBody?: Buffer },
  ) {
    if (!request.rawBody?.length) {
      throw new BadRequestException('Raw request body is required');
    }
    const rawBody = request.rawBody.toString('utf8');
    return {
      data: await this.smsService.handleProviderWebhook(
        provider,
        rawBody,
        signature,
        dto,
      ),
    };
  }
}
