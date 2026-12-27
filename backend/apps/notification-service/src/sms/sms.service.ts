import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import type { Queue } from 'bullmq';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { In, Repository } from 'typeorm';
import { PaginationQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import {
  buildPaginationMeta,
  calculateSkip,
} from '@app/common/common/utils/pagination.js';
import { SMS_QUEUE } from '@app/common/redis/redis.constants.js';
import { RedisService } from '@app/common/redis/redis.service.js';
import { AuthAudienceClient } from '../email/auth-audience.client.js';
import { renderEmailTemplate } from '../email/email-template.renderer.js';
import {
  CreateSmsCampaignDto,
  CreateSmsTemplateDto,
  TestSmsDto,
  UpdateSmsTemplateDto,
} from './dto/sms.dto.js';
import { countSmsSegments, normalizePhone } from './phone.util.js';
import { SmsCampaign } from './sms-campaign.entity.js';
import { SmsMessage } from './sms-message.entity.js';
import { SmsOptOut } from './sms-opt-out.entity.js';
import { SmsTemplate } from './sms-template.entity.js';
import { SMS_PROVIDER_TOKEN } from './sms.constants.js';
import type { SmsJobData, SmsProvider } from './sms.types.js';

const WEBHOOK_IDEMPOTENCY_PREFIX = 'sms:webhook:';
const WEBHOOK_TTL_SECONDS = 7 * 24 * 60 * 60;
const RATE_LIMIT_WINDOW_SECONDS = 60 * 60;
const RATE_LIMIT_FAILURE_MESSAGE = 'SMS service is temporarily unavailable';

export interface SendSmsInput {
  phone: string;
  text?: string;
  templateCode?: string;
  variables?: Record<string, unknown>;
  userId?: number;
  dedupeKey?: string;
}

@Injectable()
export class SmsService {
  private readonly logger = new Logger('Sms');

  constructor(
    @InjectRepository(SmsTemplate)
    private readonly templatesRepository: Repository<SmsTemplate>,
    @InjectRepository(SmsCampaign)
    private readonly campaignsRepository: Repository<SmsCampaign>,
    @InjectRepository(SmsMessage)
    private readonly messagesRepository: Repository<SmsMessage>,
    @InjectRepository(SmsOptOut)
    private readonly optOutsRepository: Repository<SmsOptOut>,
    @InjectQueue(SMS_QUEUE)
    private readonly queue: Queue<SmsJobData>,
    @Inject(SMS_PROVIDER_TOKEN)
    private readonly provider: SmsProvider,
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly audienceClient: AuthAudienceClient,
  ) {}

  async listTemplates(query: PaginationQueryDto) {
    const [items, total] = await this.templatesRepository.findAndCount({
      order: { createdAt: 'DESC' },
      skip: calculateSkip(query.page, query.limit),
      take: query.limit,
    });
    return {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async createTemplate(dto: CreateSmsTemplateDto): Promise<SmsTemplate> {
    const existing = await this.templatesRepository.findOne({
      where: { code: dto.code },
    });
    if (existing) {
      throw new ConflictException(`SMS template ${dto.code} already exists`);
    }
    return this.templatesRepository.save(
      this.templatesRepository.create({
        code: dto.code,
        name: dto.name,
        text: dto.text,
        isActive: dto.isActive ?? true,
      }),
    );
  }

  async updateTemplate(
    id: string,
    dto: UpdateSmsTemplateDto,
  ): Promise<SmsTemplate> {
    const template = await this.findTemplateOrFail(id);
    if (dto.name !== undefined) template.name = dto.name;
    if (dto.text !== undefined) template.text = dto.text;
    if (dto.isActive !== undefined) template.isActive = dto.isActive;
    return this.templatesRepository.save(template);
  }

  async deleteTemplate(id: string): Promise<{ success: true }> {
    const template = await this.findTemplateOrFail(id);
    await this.templatesRepository.remove(template);
    return { success: true };
  }

  async listCampaigns(query: PaginationQueryDto) {
    const [items, total] = await this.campaignsRepository.findAndCount({
      order: { createdAt: 'DESC' },
      skip: calculateSkip(query.page, query.limit),
      take: query.limit,
    });
    return {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async createCampaign(
    dto: CreateSmsCampaignDto,
    createdBy: number | null,
  ): Promise<SmsCampaign> {
    const template = await this.templatesRepository.findOne({
      where: { code: dto.templateCode },
    });
    if (!template) {
      throw new NotFoundException(
        `SMS template ${dto.templateCode} was not found`,
      );
    }
    const campaign = this.campaignsRepository.create({
      name: dto.name,
      templateCode: dto.templateCode,
      status: dto.scheduledAt ? 'scheduled' : 'draft',
      scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : null,
      audienceFilter: dto.audienceFilter ?? null,
      createdBy,
      stats: {},
    });
    return this.campaignsRepository.save(campaign);
  }

  async deleteCampaign(id: string): Promise<{ success: true }> {
    const campaign = await this.findCampaignOrFail(id);
    if (campaign.status === 'sending') {
      throw new ConflictException(
        'Cannot delete a campaign while it is being sent',
      );
    }
    await this.campaignsRepository.remove(campaign);
    return { success: true };
  }

  async testCampaign(
    id: string,
    dto: TestSmsDto,
    requestedBy: number,
  ): Promise<{ sent: true }> {
    await this.enforceRateLimit(
      `sms:test:${requestedBy}`,
      this.configService.get<number>('sms.testRateLimitPerHour') ?? 20,
    );
    const campaign = await this.findCampaignOrFail(id);
    const template = await this.templatesRepository.findOne({
      where: { code: campaign.templateCode, isActive: true },
    });
    if (!template) {
      throw new NotFoundException(
        `Active SMS template ${campaign.templateCode} was not found`,
      );
    }
    const phone = normalizePhone(dto.phone);
    if (!phone) {
      throw new BadRequestException('Invalid phone number');
    }
    if (await this.isOptedOut(phone)) {
      throw new BadRequestException('Phone number is opted out');
    }
    const text = renderEmailTemplate(template.text, {
      code: '123456',
      name: 'Test',
    });
    await this.provider.send({ phone, text });
    return { sent: true };
  }

  async sendCampaign(id: string): Promise<SmsCampaign> {
    const campaign = await this.findCampaignOrFail(id);
    if (campaign.status === 'cancelled') {
      throw new ConflictException('A cancelled campaign cannot be sent');
    }
    if (campaign.status === 'sent') {
      return campaign;
    }
    if (campaign.status === 'sending') {
      throw new ConflictException('SMS campaign is already being sent');
    }
    const template = await this.templatesRepository.findOne({
      where: { code: campaign.templateCode, isActive: true },
    });
    if (!template) {
      throw new NotFoundException(
        `Active SMS template ${campaign.templateCode} was not found`,
      );
    }

    const recipients = await this.resolveRecipients(campaign);
    const maxRecipients =
      this.configService.get<number>('sms.maxRecipients') ?? 1000;
    if (recipients.length > maxRecipients) {
      throw new BadRequestException(
        `SMS campaign exceeds the maximum of ${maxRecipients} recipients`,
      );
    }
    const previousStatus =
      campaign.status === 'scheduled' ? 'scheduled' : 'draft';
    const claim = await this.campaignsRepository.update(
      { id, status: In(['draft', 'scheduled']) },
      { status: 'sending' },
    );
    if (!claim.affected) {
      const current = await this.findCampaignOrFail(id);
      if (current.status === 'sent') {
        return current;
      }
      if (current.status === 'cancelled') {
        throw new ConflictException('A cancelled campaign cannot be sent');
      }
      throw new ConflictException('SMS campaign is already being sent');
    }

    try {
      for (const recipient of recipients) {
        const currentCampaign = await this.campaignsRepository.findOne({
          where: { id },
        });
        if (!currentCampaign || currentCampaign.status === 'cancelled') {
          break;
        }
        const existing = await this.messagesRepository.findOne({
          where: { campaignId: id, phone: recipient.phone },
        });
        if (existing) {
          continue;
        }
        const text = `${renderEmailTemplate(template.text, {
          name: recipient.name ?? 'Пользователь',
          phone: recipient.phone,
        })} Отписаться: STOP`.trim();
        let message: SmsMessage;
        try {
          message = await this.messagesRepository.save(
            this.messagesRepository.create({
              campaignId: id,
              phone: recipient.phone,
              userId: recipient.userId ?? null,
              text,
              segments: countSmsSegments(text),
              status: 'queued',
              attempts: 0,
              error: null,
              dedupeKey: null,
              providerMessageId: null,
            }),
          );
        } catch (error) {
          if (this.isUniqueViolation(error)) {
            continue;
          }
          throw error;
        }
        const recipientHash = createHash('sha256')
          .update(recipient.phone)
          .digest('hex')
          .slice(0, 24);
        try {
          await this.queue.add(
            'sms-delivery',
            {
              messageId: message.id,
              phone: recipient.phone,
              text,
            },
            {
              jobId: `sms-${id}-${recipientHash}`,
              attempts: 3,
              backoff: { type: 'exponential', delay: 5000 },
              removeOnComplete: { count: 500 },
              removeOnFail: { count: 500 },
            },
          );
        } catch (error) {
          await this.messagesRepository
            .delete({ id: message.id })
            .catch(() => undefined);
          throw error;
        }
      }

      const latest = await this.campaignsRepository.findOne({ where: { id } });
      if (latest?.status === 'cancelled') {
        await this.messagesRepository.update(
          { campaignId: id, status: 'queued' },
          { status: 'cancelled', error: 'Campaign cancelled' },
        );
      }
      const queued = await this.messagesRepository.count({
        where: { campaignId: id, status: 'queued' },
      });
      if (queued === 0) {
        await this.refreshCampaignStatus(id);
      }
      return this.findCampaignOrFail(id);
    } catch (error) {
      const remaining = await this.messagesRepository
        .count({ where: { campaignId: id } })
        .catch(() => 1);
      if (remaining === 0) {
        await this.campaignsRepository
          .update({ id, status: 'sending' }, { status: previousStatus })
          .catch(() => undefined);
      } else {
        await this.refreshCampaignStatus(id).catch(() => undefined);
      }
      throw error;
    }
  }

  async cancelCampaign(id: string): Promise<SmsCampaign> {
    const campaign = await this.findCampaignOrFail(id);
    if (campaign.status === 'sent' || campaign.status === 'cancelled') {
      return campaign;
    }
    await this.campaignsRepository.update({ id }, { status: 'cancelled' });
    const campaignMessages = await this.messagesRepository.find({
      where: { campaignId: id },
      select: { id: true },
    });
    const messageIds = new Set(campaignMessages.map((message) => message.id));
    await this.messagesRepository.update(
      { campaignId: id, status: 'queued' },
      { status: 'cancelled', error: 'Campaign cancelled' },
    );
    const jobs = await this.queue.getJobs(['waiting', 'delayed']);
    for (const job of jobs) {
      if (job.data.messageId && messageIds.has(job.data.messageId)) {
        await job.remove().catch(() => undefined);
      }
    }
    await this.refreshCampaignStatus(id);
    return this.findCampaignOrFail(id);
  }

  async listCampaignMessages(campaignId: string, query: PaginationQueryDto) {
    const campaign = await this.findCampaignOrFail(campaignId);
    const [items, total] = await this.messagesRepository.findAndCount({
      where: { campaignId: campaign.id },
      order: { createdAt: 'DESC' },
      skip: calculateSkip(query.page, query.limit),
      take: query.limit,
    });
    return {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async listMessages(query: PaginationQueryDto) {
    const [items, total] = await this.messagesRepository.findAndCount({
      order: { createdAt: 'DESC' },
      skip: calculateSkip(query.page, query.limit),
      take: query.limit,
    });
    return {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async listOptOuts(query: PaginationQueryDto) {
    const [items, total] = await this.optOutsRepository.findAndCount({
      order: { createdAt: 'DESC' },
      skip: calculateSkip(query.page, query.limit),
      take: query.limit,
    });
    return {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async addOptOut(rawPhone: string, source = 'admin'): Promise<SmsOptOut> {
    const phone = normalizePhone(rawPhone);
    if (!phone) {
      throw new BadRequestException('Invalid phone number');
    }
    let optOut = await this.optOutsRepository.findOne({ where: { phone } });
    if (!optOut) {
      optOut = this.optOutsRepository.create({ phone, source });
    } else {
      optOut.source = source;
    }
    return this.optOutsRepository.save(optOut);
  }

  async deleteOptOut(id: string): Promise<{ success: true }> {
    await this.optOutsRepository.delete({ id });
    return { success: true };
  }

  async sendSms(input: SendSmsInput): Promise<{
    messageId: string;
    queued: true;
    segments: number;
  }> {
    const phone = normalizePhone(input.phone);
    if (!phone) {
      throw new BadRequestException('Invalid phone number');
    }
    if (input.dedupeKey) {
      const existing = await this.messagesRepository.findOne({
        where: { dedupeKey: input.dedupeKey },
      });
      if (existing) {
        return {
          messageId: existing.id,
          queued: true,
          segments: existing.segments,
        };
      }
    }
    await this.enforceRateLimit(
      `sms:tx:rate:${phone}`,
      this.configService.get<number>('sms.transactionalRateLimitPerHour') ?? 60,
    );
    if (await this.isOptedOut(phone)) {
      throw new BadRequestException('Phone number is opted out');
    }

    let text = input.text;
    if (input.templateCode) {
      const template = await this.templatesRepository.findOne({
        where: { code: input.templateCode, isActive: true },
      });
      if (!template) {
        throw new NotFoundException(
          `Active SMS template ${input.templateCode} was not found`,
        );
      }
      text = renderEmailTemplate(template.text, input.variables ?? {});
    }
    if (!text || text.trim().length === 0) {
      throw new BadRequestException('SMS text is required');
    }

    const segments = countSmsSegments(text);
    let message: SmsMessage;
    try {
      message = await this.messagesRepository.save(
        this.messagesRepository.create({
          campaignId: null,
          phone,
          userId: input.userId ?? null,
          text,
          segments,
          status: 'queued',
          attempts: 0,
          error: null,
          dedupeKey: input.dedupeKey ?? null,
          providerMessageId: null,
        }),
      );
    } catch (error) {
      if (input.dedupeKey && this.isUniqueViolation(error)) {
        const existing = await this.messagesRepository.findOne({
          where: { dedupeKey: input.dedupeKey },
        });
        if (existing) {
          return {
            messageId: existing.id,
            queued: true,
            segments: existing.segments,
          };
        }
      }
      throw error;
    }
    const jobId = input.dedupeKey
      ? `sms-tx-${createHash('sha256').update(input.dedupeKey).digest('hex')}`
      : undefined;
    try {
      await this.queue.add(
        'sms-delivery',
        { messageId: message.id, phone, text },
        {
          ...(jobId ? { jobId } : {}),
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: { count: 500 },
          removeOnFail: { count: 500 },
        },
      );
    } catch (error) {
      await this.messagesRepository
        .delete({ id: message.id })
        .catch(() => undefined);
      throw error;
    }
    return { messageId: message.id, queued: true, segments };
  }

  async sendQueueJob(
    data: SmsJobData,
    meta?: { attempt?: number; maxAttempts?: number },
  ): Promise<void> {
    const message = await this.messagesRepository.findOne({
      where: { id: data.messageId },
    });
    if (!message || message.status !== 'queued') {
      return;
    }
    if (message.campaignId) {
      const campaign = await this.campaignsRepository.findOne({
        where: { id: message.campaignId },
      });
      if (campaign?.status === 'cancelled') {
        message.status = 'cancelled';
        message.error = 'Campaign cancelled';
        await this.messagesRepository.save(message);
        await this.refreshCampaignStatus(message.campaignId);
        return;
      }
    }
    message.attempts += 1;
    const attempt = meta?.attempt ?? message.attempts;
    const maxAttempts = meta?.maxAttempts ?? 1;
    const isFinalAttempt = attempt >= maxAttempts;
    try {
      if (await this.isOptedOut(data.phone)) {
        message.status = 'failed';
        message.error = 'Phone number is opted out';
        await this.messagesRepository.save(message);
        if (message.campaignId) {
          await this.refreshCampaignStatus(message.campaignId);
        }
        return;
      }
      const result = await this.provider.send({
        phone: data.phone,
        text: data.text,
      });
      message.status = 'sent';
      message.providerMessageId = result.providerMessageId;
      message.error = null;
      await this.messagesRepository.save(message);
      this.logger.log(
        JSON.stringify({
          event: 'sms.sent',
          messageId: message.id,
          provider: this.provider.name,
          campaignId: message.campaignId,
        }),
      );
      if (message.campaignId) {
        await this.refreshCampaignStatus(message.campaignId);
      }
    } catch (error) {
      message.error = error instanceof Error ? error.message : String(error);
      if (isFinalAttempt) {
        message.status = 'failed';
        await this.messagesRepository.save(message);
        if (message.campaignId) {
          await this.refreshCampaignStatus(message.campaignId);
        }
      } else {
        message.status = 'queued';
        await this.messagesRepository.save(message);
      }
      throw error;
    }
  }

  async handleProviderWebhook(
    provider: string,
    rawBody: string,
    signature: string | undefined,
    payload: {
      eventId: string;
      type: string;
      phone: string;
      providerMessageId?: string;
    },
  ): Promise<{ accepted: true; duplicate?: boolean }> {
    const providerName = provider.trim().toLowerCase();
    if (!/^[a-z0-9_-]{1,64}$/.test(providerName)) {
      throw new BadRequestException('Unsupported SMS webhook provider');
    }
    if (!rawBody) {
      throw new BadRequestException('Raw request body is required');
    }
    this.verifyWebhookSignature(rawBody, signature);
    const idempotencyKey = `${WEBHOOK_IDEMPOTENCY_PREFIX}${providerName}:${payload.eventId}`;
    const acquired = await this.redisService.setNx(
      idempotencyKey,
      '1',
      WEBHOOK_TTL_SECONDS,
    );
    if (!acquired) {
      return { accepted: true, duplicate: true };
    }
    try {
      const phone = normalizePhone(payload.phone) ?? payload.phone;
      if (payload.type === 'stop') {
        await this.addOptOut(phone, providerName);
        return { accepted: true };
      }
      const message = payload.providerMessageId
        ? await this.messagesRepository.findOne({
            where: { providerMessageId: payload.providerMessageId },
          })
        : await this.messagesRepository.findOne({
            where: { phone },
            order: { createdAt: 'DESC' },
          });
      if (message) {
        if (payload.type === 'delivered') {
          message.status = 'delivered';
        } else if (payload.type === 'failed') {
          message.status = 'failed';
        }
        await this.messagesRepository.save(message);
        if (message.campaignId) {
          await this.refreshCampaignStatus(message.campaignId);
        }
      }
      return { accepted: true };
    } catch (error) {
      await this.redisService.del(idempotencyKey).catch(() => undefined);
      throw error;
    }
  }

  async onCampaignScheduled(campaign: SmsCampaign): Promise<void> {
    if (
      campaign.status === 'scheduled' &&
      (!campaign.scheduledAt || campaign.scheduledAt.getTime() <= Date.now())
    ) {
      await this.sendCampaign(campaign.id);
    }
  }

  async sendDueScheduledCampaigns(): Promise<void> {
    const due = await this.campaignsRepository
      .createQueryBuilder('campaign')
      .where('campaign.status = :status', { status: 'scheduled' })
      .andWhere('campaign.scheduledAt IS NOT NULL')
      .andWhere('campaign.scheduledAt <= NOW()')
      .limit(20)
      .getMany();
    for (const campaign of due) {
      await this.sendCampaign(campaign.id).catch((error: unknown) => {
        this.logger.warn(
          JSON.stringify({
            event: 'sms.scheduled_send_failed',
            campaignId: campaign.id,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      });
    }
  }

  private verifyWebhookSignature(
    rawBody: string,
    signature: string | undefined,
  ): void {
    if (!signature) {
      throw new BadRequestException('Missing SMS webhook signature');
    }
    const secret = this.configService.getOrThrow<string>(
      'security.internalApiKey',
    );
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    const provided = signature.replace(/^sha256=/, '');
    const left = Buffer.from(provided);
    const right = Buffer.from(expected);
    if (left.length !== right.length || !timingSafeEqual(left, right)) {
      throw new BadRequestException('Invalid SMS webhook signature');
    }
  }

  private async refreshCampaignStatus(campaignId: string): Promise<void> {
    await this.campaignsRepository.manager.transaction(async (manager) => {
      const campaign = await manager.findOne(SmsCampaign, {
        where: { id: campaignId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!campaign) {
        return;
      }
      const messages = await manager.find(SmsMessage, {
        where: { campaignId },
      });
      const stats = {
        total: messages.length,
        queued: messages.filter((m) => m.status === 'queued').length,
        sent: messages.filter((m) => ['sent', 'delivered'].includes(m.status))
          .length,
        failed: messages.filter((m) => m.status === 'failed').length,
        cancelled: messages.filter((m) => m.status === 'cancelled').length,
      };
      campaign.stats = stats;
      if (campaign.status === 'sending' && stats.queued === 0) {
        campaign.status = 'sent';
      }
      await manager.save(campaign);
    });
  }

  private async enforceRateLimit(key: string, limit: number): Promise<void> {
    let current: number;
    try {
      current = await this.redisService.incrementWithTtl(
        key,
        RATE_LIMIT_WINDOW_SECONDS,
      );
    } catch (error) {
      this.logger.error(
        JSON.stringify({
          event: 'sms.rate_limit_unavailable',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      throw new ServiceUnavailableException(RATE_LIMIT_FAILURE_MESSAGE);
    }
    if (current > limit) {
      throw new HttpException(
        'Too many SMS requests',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === '23505'
    );
  }

  private async resolveRecipients(
    campaign: SmsCampaign,
  ): Promise<Array<{ phone: string; userId?: number; name?: string }>> {
    const filter = campaign.audienceFilter ?? {};
    const byPhone = new Map<
      string,
      { phone: string; userId?: number; name?: string }
    >();

    for (const raw of filter.phones ?? []) {
      const phone = normalizePhone(String(raw));
      if (phone) {
        byPhone.set(phone, { phone });
      }
    }

    if ((filter.roles && filter.roles.length > 0) || byPhone.size === 0) {
      const audience = await this.audienceClient.fetchAudience({
        roles: filter.roles,
        activeOnly: filter.activeOnly,
      });
      for (const user of audience) {
        if (!user.phone) {
          continue;
        }
        const phone = normalizePhone(user.phone);
        if (phone && !byPhone.has(phone)) {
          byPhone.set(phone, { phone, userId: user.id, name: user.name });
        }
      }
    }

    const phones = [...byPhone.keys()];
    if (phones.length === 0) {
      return [];
    }
    const optedOut = await this.optOutsRepository.find({
      where: { phone: In(phones) },
    });
    const optedOutSet = new Set(optedOut.map((item) => item.phone));
    return [...byPhone.values()].filter(
      (recipient) => !optedOutSet.has(recipient.phone),
    );
  }

  private async isOptedOut(phone: string): Promise<boolean> {
    return this.optOutsRepository.exists({ where: { phone } });
  }

  private async findTemplateOrFail(id: string): Promise<SmsTemplate> {
    const template = await this.templatesRepository.findOne({ where: { id } });
    if (!template) {
      throw new NotFoundException(`SMS template ${id} was not found`);
    }
    return template;
  }

  private async findCampaignOrFail(id: string): Promise<SmsCampaign> {
    const campaign = await this.campaignsRepository.findOne({
      where: { id },
    });
    if (!campaign) {
      throw new NotFoundException(`SMS campaign ${id} was not found`);
    }
    return campaign;
  }
}
