import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Mailer } from '@nestjs/mail';
import { InjectRepository } from '@nestjs/typeorm';
import type { Queue } from 'bullmq';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { In, Repository } from 'typeorm';
import {
  buildPaginationMeta,
  calculateSkip,
} from '@app/common/common/utils/pagination.js';
import type { PaginationQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import { EMAIL_QUEUE } from '@app/common/redis/redis.constants.js';
import { RedisService } from '@app/common/redis/redis.service.js';
import { AuthAudienceClient } from './auth-audience.client.js';
import {
  CreateEmailCampaignDto,
  TestEmailDto,
} from './dto/email-campaign.dto.js';
import { CreateEmailTemplateDto } from './dto/create-email-template.dto.js';
import { UpdateEmailTemplateDto } from './dto/update-email-template.dto.js';
import { EmailCampaign } from './email-campaign.entity.js';
import { EmailDelivery } from './email-delivery.entity.js';
import {
  EmailSuppression,
  type EmailSuppressionReason,
} from './email-suppression.entity.js';
import { EmailTemplate } from './email-template.entity.js';
import { compileMjml, renderEmailTemplate } from './email-template.renderer.js';
import {
  signUnsubscribeToken,
  verifyUnsubscribeToken,
} from './email-unsubscribe.util.js';
import type { EmailJobData } from './email.types.js';

const WEBHOOK_IDEMPOTENCY_PREFIX = 'email:webhook:';
const WEBHOOK_TTL_SECONDS = 7 * 24 * 60 * 60;
const RATE_LIMIT_WINDOW_SECONDS = 60 * 60;
const RATE_LIMIT_FAILURE_MESSAGE = 'Email service is temporarily unavailable';

@Injectable()
export class EmailService {
  private readonly logger = new Logger('Email');

  constructor(
    @InjectRepository(EmailTemplate)
    private readonly templatesRepository: Repository<EmailTemplate>,
    @InjectRepository(EmailCampaign)
    private readonly campaignsRepository: Repository<EmailCampaign>,
    @InjectRepository(EmailDelivery)
    private readonly deliveriesRepository: Repository<EmailDelivery>,
    @InjectRepository(EmailSuppression)
    private readonly suppressionsRepository: Repository<EmailSuppression>,
    @InjectQueue(EMAIL_QUEUE)
    private readonly queue: Queue<EmailJobData>,
    private readonly mailer: Mailer,
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly audienceClient: AuthAudienceClient,
  ) {}

  private get unsubscribeSecret(): string {
    return this.configService.getOrThrow<string>('mail.unsubscribeSecret');
  }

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

  async createTemplate(dto: CreateEmailTemplateDto): Promise<EmailTemplate> {
    const existing = await this.templatesRepository.findOne({
      where: { code: dto.code },
    });
    if (existing) {
      throw new ConflictException(`Email template ${dto.code} already exists`);
    }
    const html = await this.resolveHtml(dto.html, dto.mjml);
    const template = this.templatesRepository.create({
      code: dto.code,
      name: dto.name,
      subject: dto.subject,
      mjml: dto.mjml ?? null,
      html,
      isActive: dto.isActive ?? true,
    });
    return this.templatesRepository.save(template);
  }

  async updateTemplate(
    id: string,
    dto: UpdateEmailTemplateDto,
  ): Promise<EmailTemplate> {
    const template = await this.findTemplateOrFail(id);
    if (dto.code && dto.code !== template.code) {
      const duplicate = await this.templatesRepository.findOne({
        where: { code: dto.code },
      });
      if (duplicate) {
        throw new ConflictException(
          `Email template ${dto.code} already exists`,
        );
      }
      template.code = dto.code;
    }
    if (dto.name !== undefined) template.name = dto.name;
    if (dto.subject !== undefined) template.subject = dto.subject;
    if (dto.isActive !== undefined) template.isActive = dto.isActive;
    if (dto.mjml !== undefined) {
      template.mjml = dto.mjml;
      template.html = await this.resolveHtml(dto.html, dto.mjml);
    } else if (dto.html !== undefined) {
      template.html = dto.html;
    }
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
    dto: CreateEmailCampaignDto,
    createdBy: number | null,
  ): Promise<EmailCampaign> {
    const template = await this.templatesRepository.findOne({
      where: { code: dto.templateCode },
    });
    if (!template) {
      throw new NotFoundException(
        `Email template ${dto.templateCode} was not found`,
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
    dto: TestEmailDto,
    requestedBy: number,
  ): Promise<{ sent: true }> {
    await this.enforceRateLimit(
      `email:test:${requestedBy}`,
      this.configService.get<number>('mail.testRateLimitPerHour') ?? 20,
    );
    const campaign = await this.findCampaignOrFail(id);
    const template = await this.templatesRepository.findOne({
      where: { code: campaign.templateCode, isActive: true },
    });
    if (!template) {
      throw new NotFoundException(
        `Active email template ${campaign.templateCode} was not found`,
      );
    }
    if (await this.isSuppressed(dto.email)) {
      throw new BadRequestException('Recipient is in the suppression list');
    }
    const rendered = this.renderTemplate(template, {
      email: dto.email,
      name: 'Test',
      code: '123456',
    });
    await this.mailer.send({
      to: dto.email,
      subject: template.subject,
      html: rendered.html,
      text: rendered.text,
    });
    return { sent: true };
  }

  async sendCampaign(id: string): Promise<EmailCampaign> {
    const campaign = await this.findCampaignOrFail(id);
    if (campaign.status === 'cancelled') {
      throw new ConflictException('A cancelled campaign cannot be sent');
    }
    if (campaign.status === 'sent') {
      return campaign;
    }
    if (campaign.status === 'sending') {
      throw new ConflictException('Email campaign is already being sent');
    }
    const template = await this.templatesRepository.findOne({
      where: { code: campaign.templateCode },
    });
    if (!template || !template.isActive) {
      throw new NotFoundException(
        `Active email template ${campaign.templateCode} was not found`,
      );
    }

    const recipients = await this.resolveRecipients(campaign);
    const maxRecipients =
      this.configService.get<number>('mail.maxRecipients') ?? 1000;
    if (recipients.length > maxRecipients) {
      throw new BadRequestException(
        `Email campaign exceeds the maximum of ${maxRecipients} recipients`,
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
      throw new ConflictException('Email campaign is already being sent');
    }

    try {
      for (const recipient of recipients) {
        const currentCampaign = await this.campaignsRepository.findOne({
          where: { id },
        });
        if (!currentCampaign || currentCampaign.status === 'cancelled') {
          break;
        }
        const existing = await this.deliveriesRepository.findOne({
          where: {
            campaignId: id,
            recipientEmail: recipient.email,
          },
        });
        if (existing) {
          continue;
        }
        let delivery: EmailDelivery;
        try {
          delivery = await this.deliveriesRepository.save(
            this.deliveriesRepository.create({
              campaignId: id,
              recipientEmail: recipient.email,
              userId: recipient.userId ?? null,
              dedupeKey: null,
              status: 'queued',
              attempts: 0,
              error: null,
              providerMessageId: null,
            }),
          );
        } catch (error) {
          if (this.isUniqueViolation(error)) {
            continue;
          }
          throw error;
        }
        const rendered = this.renderTemplateWithUnsubscribe(
          template,
          recipient,
        );
        const recipientHash = createHash('sha256')
          .update(recipient.email)
          .digest('hex')
          .slice(0, 24);
        try {
          await this.queue.add(
            'email-delivery',
            {
              deliveryId: delivery.id,
              to: recipient.email,
              subject: rendered.subject,
              html: rendered.html,
              text: rendered.text,
              headers: rendered.headers,
              campaignId: id,
            },
            {
              jobId: `email-${id}-${recipientHash}`,
              attempts: 3,
              backoff: { type: 'exponential', delay: 5000 },
              removeOnComplete: { count: 500 },
              removeOnFail: { count: 500 },
            },
          );
        } catch (error) {
          await this.deliveriesRepository
            .delete({ id: delivery.id })
            .catch(() => undefined);
          throw error;
        }
      }

      const latest = await this.campaignsRepository.findOne({
        where: { id },
      });
      if (latest?.status === 'cancelled') {
        await this.deliveriesRepository.update(
          { campaignId: id, status: 'queued' },
          { status: 'cancelled', error: 'Campaign cancelled' },
        );
      }
      const queued = await this.deliveriesRepository.count({
        where: { campaignId: id, status: 'queued' },
      });
      if (queued === 0) {
        await this.refreshCampaignStatus(id);
      }
      return this.findCampaignOrFail(id);
    } catch (error) {
      const remaining = await this.deliveriesRepository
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

  async cancelCampaign(id: string): Promise<EmailCampaign> {
    const campaign = await this.findCampaignOrFail(id);
    if (campaign.status === 'sent' || campaign.status === 'cancelled') {
      return campaign;
    }
    await this.campaignsRepository.update({ id }, { status: 'cancelled' });
    await this.deliveriesRepository.update(
      { campaignId: id, status: 'queued' },
      { status: 'cancelled', error: 'Campaign cancelled' },
    );
    const jobs = await this.queue.getJobs(['waiting', 'delayed']);
    for (const job of jobs) {
      if (job.data.campaignId === id) {
        await job.remove().catch(() => undefined);
      }
    }
    await this.refreshCampaignStatus(id);
    return this.findCampaignOrFail(id);
  }

  async listCampaignDeliveries(
    campaignId: string,
    query: PaginationQueryDto & { status?: string },
  ): Promise<{
    items: EmailDelivery[];
    meta: ReturnType<typeof buildPaginationMeta>;
  }> {
    const campaign = await this.findCampaignOrFail(campaignId);
    const builder = this.deliveriesRepository
      .createQueryBuilder('delivery')
      .where('delivery.campaignId = :campaignId', { campaignId: campaign.id });
    if (query.status) {
      builder.andWhere('delivery.status = :status', { status: query.status });
    }
    builder
      .orderBy('delivery.createdAt', 'DESC')
      .skip(calculateSkip(query.page, query.limit))
      .take(query.limit);
    const [items, total] = await builder.getManyAndCount();
    return {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async listSuppressions(query: PaginationQueryDto) {
    const [items, total] = await this.suppressionsRepository.findAndCount({
      order: { createdAt: 'DESC' },
      skip: calculateSkip(query.page, query.limit),
      take: query.limit,
    });
    return {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async addSuppression(
    email: string,
    reason: EmailSuppressionReason,
    source = 'admin',
  ): Promise<EmailSuppression> {
    return this.upsertSuppression(email, reason, source);
  }

  async deleteSuppression(id: string): Promise<{ success: true }> {
    await this.suppressionsRepository.delete({ id });
    return { success: true };
  }

  async sendTransactional(input: {
    to: string;
    subject?: string;
    html?: string;
    text?: string;
    templateCode?: string;
    variables?: Record<string, unknown>;
    userId?: number;
    dedupeKey?: string;
  }): Promise<{ deliveryId: string; queued: true }> {
    const to = input.to.toLowerCase();
    if (input.dedupeKey) {
      const existing = await this.deliveriesRepository.findOne({
        where: { dedupeKey: input.dedupeKey },
      });
      if (existing) {
        return { deliveryId: existing.id, queued: true };
      }
    }
    await this.enforceRateLimit(
      `email:tx:rate:${to}`,
      this.configService.get<number>('mail.transactionalRateLimitPerHour') ??
        60,
    );
    if (await this.isSuppressed(to)) {
      throw new BadRequestException('Recipient is in the suppression list');
    }

    let subject = input.subject;
    let html = input.html;
    let text = input.text;
    if (input.templateCode) {
      const template = await this.templatesRepository.findOne({
        where: { code: input.templateCode, isActive: true },
      });
      if (!template) {
        throw new NotFoundException(
          `Active email template ${input.templateCode} was not found`,
        );
      }
      const rendered = this.renderTemplate(template, input.variables ?? {});
      subject = rendered.subject;
      html = rendered.html;
      text = rendered.text;
    }
    if (!subject || (!html && !text)) {
      throw new BadRequestException('Email subject and html/text are required');
    }

    let delivery: EmailDelivery;
    try {
      delivery = await this.deliveriesRepository.save(
        this.deliveriesRepository.create({
          campaignId: null,
          recipientEmail: to,
          userId: input.userId ?? null,
          dedupeKey: input.dedupeKey ?? null,
          status: 'queued',
          attempts: 0,
          error: null,
          providerMessageId: null,
        }),
      );
    } catch (error) {
      if (input.dedupeKey && this.isUniqueViolation(error)) {
        const existing = await this.deliveriesRepository.findOne({
          where: { dedupeKey: input.dedupeKey },
        });
        if (existing) {
          return { deliveryId: existing.id, queued: true };
        }
      }
      throw error;
    }
    const jobId = input.dedupeKey
      ? `email-tx-${createHash('sha256').update(input.dedupeKey).digest('hex')}`
      : undefined;
    try {
      await this.queue.add(
        'email-delivery',
        {
          deliveryId: delivery.id,
          to,
          subject,
          html: html ?? undefined,
          text,
          campaignId: null,
        },
        {
          ...(jobId ? { jobId } : {}),
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: { count: 500 },
          removeOnFail: { count: 500 },
        },
      );
    } catch (error) {
      await this.deliveriesRepository
        .delete({ id: delivery.id })
        .catch(() => undefined);
      throw error;
    }
    return { deliveryId: delivery.id, queued: true };
  }

  async sendDelivery(
    data: EmailJobData,
    meta?: { attempt?: number; maxAttempts?: number },
  ): Promise<void> {
    const delivery = await this.deliveriesRepository.findOne({
      where: { id: data.deliveryId },
    });
    if (!delivery || delivery.status !== 'queued') {
      return;
    }
    if (delivery.campaignId) {
      const campaign = await this.campaignsRepository.findOne({
        where: { id: delivery.campaignId },
      });
      if (campaign?.status === 'cancelled') {
        delivery.status = 'cancelled';
        delivery.error = 'Campaign cancelled';
        await this.deliveriesRepository.save(delivery);
        await this.refreshCampaignStatus(delivery.campaignId);
        return;
      }
    }
    delivery.attempts += 1;
    const attempt = meta?.attempt ?? delivery.attempts;
    const maxAttempts = meta?.maxAttempts ?? 1;
    const isFinalAttempt = attempt >= maxAttempts;
    try {
      if (await this.isSuppressed(data.to)) {
        delivery.status = 'failed';
        delivery.error = 'Recipient is suppressed';
        await this.deliveriesRepository.save(delivery);
        if (delivery.campaignId) {
          await this.refreshCampaignStatus(delivery.campaignId);
        }
        return;
      }
      const result = await this.mailer.send({
        to: data.to,
        subject: data.subject,
        html: data.html,
        text: data.text,
        headers: data.headers,
      });
      delivery.status = 'sent';
      delivery.providerMessageId =
        result.providerMessageId ?? result.messageId ?? null;
      delivery.error = null;
      await this.deliveriesRepository.save(delivery);
      this.logger.log(
        JSON.stringify({
          event: 'email.sent',
          deliveryId: delivery.id,
          campaignId: delivery.campaignId,
        }),
      );
      if (delivery.campaignId) {
        await this.refreshCampaignStatus(delivery.campaignId);
      }
    } catch (error) {
      delivery.error = error instanceof Error ? error.message : String(error);
      if (isFinalAttempt) {
        delivery.status = 'failed';
        await this.deliveriesRepository.save(delivery);
        if (delivery.campaignId) {
          await this.refreshCampaignStatus(delivery.campaignId);
        }
      } else {
        delivery.status = 'queued';
        await this.deliveriesRepository.save(delivery);
      }
      throw error;
    }
  }

  previewUnsubscribeToken(token: string): string {
    const email = verifyUnsubscribeToken(token, this.unsubscribeSecret);
    if (!email) {
      throw new BadRequestException('Invalid or expired unsubscribe token');
    }
    return email;
  }

  async unsubscribeWithToken(token: string): Promise<string> {
    const email = this.previewUnsubscribeToken(token);
    await this.upsertSuppression(email, 'unsubscribed', 'unsubscribe-link');
    return email;
  }

  async handleProviderWebhook(
    provider: string,
    rawBody: string,
    signature: string | undefined,
    payload: {
      eventId: string;
      type: string;
      email: string;
      providerMessageId?: string;
    },
  ): Promise<{ accepted: true; duplicate?: boolean }> {
    const providerName = provider.trim().toLowerCase();
    if (!/^[a-z0-9_-]{1,64}$/.test(providerName)) {
      throw new BadRequestException('Unsupported email webhook provider');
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
      const email = payload.email.toLowerCase();
      const delivery = payload.providerMessageId
        ? await this.deliveriesRepository.findOne({
            where: { providerMessageId: payload.providerMessageId },
          })
        : await this.deliveriesRepository.findOne({
            where: { recipientEmail: email },
            order: { createdAt: 'DESC' },
          });

      const statusMap: Record<string, EmailDelivery['status']> = {
        delivered: 'delivered',
        bounced: 'bounced',
        hard_bounce: 'bounced',
        complained: 'complained',
        failed: 'failed',
      };
      const status = statusMap[payload.type];
      if (delivery && status) {
        delivery.status = status;
        await this.deliveriesRepository.save(delivery);
      }
      if (payload.type === 'bounced' || payload.type === 'hard_bounce') {
        await this.upsertSuppression(email, 'hard_bounce', providerName);
      } else if (payload.type === 'complained') {
        await this.upsertSuppression(email, 'complaint', providerName);
      }
      return { accepted: true };
    } catch (error) {
      await this.redisService.del(idempotencyKey).catch(() => undefined);
      throw error;
    }
  }

  async onCampaignScheduled(campaign: EmailCampaign): Promise<void> {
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
            event: 'email.scheduled_send_failed',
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
      throw new BadRequestException('Missing email webhook signature');
    }
    const expected = createHmac('sha256', this.unsubscribeSecret)
      .update(rawBody)
      .digest('hex');
    const provided = signature.replace(/^sha256=/, '');
    const left = Buffer.from(provided);
    const right = Buffer.from(expected);
    if (left.length !== right.length || !timingSafeEqual(left, right)) {
      throw new BadRequestException('Invalid email webhook signature');
    }
  }

  private async refreshCampaignStatus(campaignId: string): Promise<void> {
    await this.campaignsRepository.manager.transaction(async (manager) => {
      const campaign = await manager.findOne(EmailCampaign, {
        where: { id: campaignId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!campaign) {
        return;
      }
      const deliveries = await manager.find(EmailDelivery, {
        where: { campaignId },
      });
      const stats = {
        total: deliveries.length,
        queued: deliveries.filter((d) => d.status === 'queued').length,
        sent: deliveries.filter((d) =>
          ['sent', 'delivered', 'bounced', 'complained'].includes(d.status),
        ).length,
        failed: deliveries.filter((d) => d.status === 'failed').length,
        cancelled: deliveries.filter((d) => d.status === 'cancelled').length,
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
          event: 'email.rate_limit_unavailable',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      throw new ServiceUnavailableException(RATE_LIMIT_FAILURE_MESSAGE);
    }
    if (current > limit) {
      throw new HttpException(
        'Too many email requests',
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
    campaign: EmailCampaign,
  ): Promise<Array<{ email: string; userId?: number }>> {
    const filter = campaign.audienceFilter ?? {};
    const byEmail = new Map<string, { email: string; userId?: number }>();

    for (const raw of filter.emails ?? []) {
      const email = String(raw).trim().toLowerCase();
      if (email) {
        byEmail.set(email, { email });
      }
    }

    if ((filter.roles && filter.roles.length > 0) || byEmail.size === 0) {
      const audience = await this.audienceClient.fetchAudience({
        roles: filter.roles,
        activeOnly: filter.activeOnly,
      });
      for (const user of audience) {
        const email = user.email.toLowerCase();
        if (email && !byEmail.has(email)) {
          byEmail.set(email, { email, userId: user.id });
        }
      }
    }

    const emails = [...byEmail.keys()];
    if (emails.length === 0) {
      return [];
    }
    const suppressed = await this.suppressionsRepository.find({
      where: { email: In(emails) },
    });
    const suppressedSet = new Set(
      suppressed.map((item) => item.email.toLowerCase()),
    );
    return [...byEmail.values()].filter(
      (recipient) => !suppressedSet.has(recipient.email),
    );
  }

  private renderTemplate(
    template: EmailTemplate,
    context: Record<string, unknown>,
  ): { subject: string; html: string; text: string } {
    const html = renderEmailTemplate(template.html, context);
    const text = html
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return {
      subject: renderEmailTemplate(template.subject, context),
      html,
      text,
    };
  }

  private renderTemplateWithUnsubscribe(
    template: EmailTemplate,
    recipient: { email: string; userId?: number },
  ): {
    subject: string;
    html: string;
    text: string;
    headers: Record<string, string>;
  } {
    const token = signUnsubscribeToken(recipient.email, this.unsubscribeSecret);
    const publicApiUrl =
      this.configService.getOrThrow<string>('app.publicApiUrl');
    const unsubscribeUrl = `${publicApiUrl}/api/v1/email/unsubscribe?token=${encodeURIComponent(token)}`;
    const rendered = this.renderTemplate(template, {
      email: recipient.email,
      unsubscribeUrl,
      name: 'Пользователь',
      code: '123456',
    });
    const footer = `<p style="font-size:12px;color:#666"><a href="${unsubscribeUrl}">Отписаться от рассылки</a></p>`;
    return {
      ...rendered,
      html: `${rendered.html}${footer}`,
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    };
  }

  private async resolveHtml(
    html: string | undefined,
    mjml: string | undefined,
  ): Promise<string> {
    if (mjml && mjml.trim().length > 0) {
      return compileMjml(mjml);
    }
    if (html && html.trim().length > 0) {
      return html;
    }
    throw new BadRequestException(
      'Either mjml or html template content is required',
    );
  }

  private async isSuppressed(email: string): Promise<boolean> {
    return this.suppressionsRepository.exists({
      where: { email: email.toLowerCase() },
    });
  }

  private async upsertSuppression(
    email: string,
    reason: EmailSuppressionReason,
    source: string,
  ): Promise<EmailSuppression> {
    const normalized = email.toLowerCase();
    let suppression = await this.suppressionsRepository.findOne({
      where: { email: normalized },
    });
    if (!suppression) {
      suppression = this.suppressionsRepository.create({
        email: normalized,
        reason,
        source,
      });
    } else {
      suppression.reason = reason;
      suppression.source = source;
    }
    return this.suppressionsRepository.save(suppression);
  }

  private async findTemplateOrFail(id: string): Promise<EmailTemplate> {
    const template = await this.templatesRepository.findOne({ where: { id } });
    if (!template) {
      throw new NotFoundException(`Email template ${id} was not found`);
    }
    return template;
  }

  private async findCampaignOrFail(id: string): Promise<EmailCampaign> {
    const campaign = await this.campaignsRepository.findOne({ where: { id } });
    if (!campaign) {
      throw new NotFoundException(`Email campaign ${id} was not found`);
    }
    return campaign;
  }
}
