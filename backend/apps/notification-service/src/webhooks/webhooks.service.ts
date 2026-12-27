import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import { createHash, randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import {
  buildPaginationMeta,
  calculateSkip,
} from '@app/common/common/utils/pagination.js';
import type { PaginationQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import { WEBHOOKS_QUEUE } from '@app/common/redis/redis.constants.js';
import { RedisService } from '@app/common/redis/redis.service.js';
import type {
  CreateWebhookEndpointDto,
  QueryWebhookDeliveriesDto,
  UpdateWebhookEndpointDto,
} from './dto/webhooks.dto.js';
import { IncomingWebhookEvent } from './incoming-webhook-event.entity.js';
import { postJsonPinned } from './webhook-http.client.js';
import { WebhookCryptoService } from './webhook-crypto.service.js';
import { WebhookDeliveryAttempt } from './webhook-delivery-attempt.entity.js';
import { WebhookDelivery } from './webhook-delivery.entity.js';
import { WebhookEndpoint } from './webhook-endpoint.entity.js';
import { WebhookEvent } from './webhook-event.entity.js';
import { SsrfError } from './ssrf.js';
import { SsrfValidatorService } from './ssrf-validator.service.js';
import { WEBHOOK_EVENT_TYPES, webhookBackoffMs } from './webhooks.constants.js';

const SECRET_OVERLAP_MS = 24 * 60 * 60 * 1000;

export interface DispatchWebhookInput {
  eventId?: string;
  type: string;
  payload: Record<string, unknown>;
  source?: string;
}

export interface PublicWebhookEndpoint {
  id: string;
  url: string;
  description: string | null;
  events: string[];
  isActive: boolean;
  createdBy: number | null;
  previousSecretExpiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function parseEventVersion(type: string): number {
  const match = /\.v(\d+)$/.exec(type);
  return match ? Number(match[1]) : 1;
}

function safeJobPart(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
}

function pickHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const raw = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(raw)) {
    return raw[0];
  }
  return raw;
}

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger('Webhooks');

  constructor(
    @InjectRepository(WebhookEndpoint)
    private readonly endpointsRepository: Repository<WebhookEndpoint>,
    @InjectRepository(WebhookDelivery)
    private readonly deliveriesRepository: Repository<WebhookDelivery>,
    @InjectRepository(WebhookDeliveryAttempt)
    private readonly attemptsRepository: Repository<WebhookDeliveryAttempt>,
    @InjectRepository(WebhookEvent)
    private readonly eventsRepository: Repository<WebhookEvent>,
    @InjectRepository(IncomingWebhookEvent)
    private readonly incomingRepository: Repository<IncomingWebhookEvent>,
    @InjectQueue(WEBHOOKS_QUEUE)
    private readonly queue: Queue,
    private readonly configService: ConfigService,
    private readonly crypto: WebhookCryptoService,
    private readonly ssrfValidator: SsrfValidatorService,
    private readonly redisService: RedisService,
  ) {}

  private toPublic(endpoint: WebhookEndpoint): PublicWebhookEndpoint {
    return {
      id: endpoint.id,
      url: endpoint.url,
      description: endpoint.description,
      events: endpoint.events,
      isActive: endpoint.isActive,
      createdBy: endpoint.createdBy,
      previousSecretExpiresAt: endpoint.previousSecretExpiresAt,
      createdAt: endpoint.createdAt,
      updatedAt: endpoint.updatedAt,
    };
  }

  async listEndpoints(
    query: PaginationQueryDto,
  ): Promise<{
    items: PublicWebhookEndpoint[];
    meta: ReturnType<typeof buildPaginationMeta>;
  }> {
    const [items, total] = await this.endpointsRepository.findAndCount({
      order: { createdAt: 'DESC' },
      skip: calculateSkip(query.page, query.limit),
      take: query.limit,
    });
    return {
      items: items.map((endpoint) => this.toPublic(endpoint)),
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async getEndpoint(id: string): Promise<PublicWebhookEndpoint> {
    return this.toPublic(await this.findEndpointOrFail(id));
  }

  async createEndpoint(
    dto: CreateWebhookEndpointDto,
    createdBy: number | null,
  ): Promise<PublicWebhookEndpoint & { secret: string }> {
    this.ssrfValidator.validateUrlSyntax(dto.url);
    const secret = this.crypto.generateSecret();
    const endpoint = await this.endpointsRepository.save(
      this.endpointsRepository.create({
        url: dto.url.trim(),
        description: dto.description?.trim() || null,
        events: this.normalizeEvents(dto.events),
        secretEncrypted: this.crypto.encrypt(secret),
        previousSecretEncrypted: null,
        previousSecretExpiresAt: null,
        isActive: dto.isActive ?? true,
        createdBy,
      }),
    );
    return { ...this.toPublic(endpoint), secret };
  }

  async updateEndpoint(
    id: string,
    dto: UpdateWebhookEndpointDto,
  ): Promise<PublicWebhookEndpoint> {
    const endpoint = await this.findEndpointOrFail(id);
    if (dto.url !== undefined) {
      this.ssrfValidator.validateUrlSyntax(dto.url);
      endpoint.url = dto.url.trim();
    }
    if (dto.description !== undefined) {
      endpoint.description = dto.description.trim() || null;
    }
    if (dto.events !== undefined) {
      endpoint.events = this.normalizeEvents(dto.events);
    }
    if (dto.isActive !== undefined) {
      endpoint.isActive = dto.isActive;
    }
    const saved = await this.endpointsRepository.save(endpoint);
    return this.toPublic(saved);
  }

  async deleteEndpoint(id: string): Promise<{ success: true }> {
    const endpoint = await this.findEndpointOrFail(id);
    await this.endpointsRepository.remove(endpoint);
    return { success: true };
  }

  async rotateSecret(id: string): Promise<{
    id: string;
    secret: string;
    previousSecretExpiresAt: Date;
  }> {
    const endpoint = await this.findEndpointOrFail(id);
    const newSecret = this.crypto.generateSecret();
    endpoint.previousSecretEncrypted = endpoint.secretEncrypted;
    endpoint.previousSecretExpiresAt = new Date(Date.now() + SECRET_OVERLAP_MS);
    endpoint.secretEncrypted = this.crypto.encrypt(newSecret);
    await this.endpointsRepository.save(endpoint);
    return {
      id: endpoint.id,
      secret: newSecret,
      previousSecretExpiresAt: endpoint.previousSecretExpiresAt,
    };
  }

  async testEndpoint(
    id: string,
  ): Promise<{ deliveryId: string; eventId: string; status: string }> {
    const endpoint = await this.findEndpointOrFail(id);
    if (!endpoint.isActive) {
      throw new ConflictException('Webhook endpoint is disabled');
    }
    const eventId = randomUUID();
    const type = 'webhook.test.v1';
    const payload = {
      id: eventId,
      type,
      version: 1,
      createdAt: new Date().toISOString(),
      data: {
        message: 'This is a test webhook delivery',
        endpointId: endpoint.id,
      },
    };
    const delivery = await this.deliveriesRepository.save(
      this.deliveriesRepository.create({
        endpointId: endpoint.id,
        eventId,
        eventType: type,
        payload,
        status: 'pending',
        attempts: 0,
        generation: 0,
        lastStatusCode: null,
        lastError: null,
        lastResponseSnippet: null,
        nextAttemptAt: null,
        deliveredAt: null,
      }),
    );
    await this.enqueueDelivery(delivery, 0, `-t${Date.now()}`);
    return { deliveryId: delivery.id, eventId, status: delivery.status };
  }

  async listDeliveries(query: QueryWebhookDeliveriesDto): Promise<{
    items: WebhookDelivery[];
    meta: ReturnType<typeof buildPaginationMeta>;
  }> {
    const builder = this.deliveriesRepository.createQueryBuilder('delivery');
    if (query.endpointId) {
      builder.andWhere('delivery.endpointId = :endpointId', {
        endpointId: query.endpointId,
      });
    }
    if (query.status) {
      builder.andWhere('delivery.status = :status', { status: query.status });
    }
    if (query.eventType) {
      builder.andWhere('delivery.eventType = :eventType', {
        eventType: query.eventType,
      });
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

  async getDelivery(
    id: string,
  ): Promise<WebhookDelivery & { attemptHistory: WebhookDeliveryAttempt[] }> {
    const delivery = await this.deliveriesRepository.findOne({
      where: { id },
      relations: { endpoint: true },
    });
    if (!delivery) {
      throw new NotFoundException(
        `Webhook delivery with id ${id} was not found`,
      );
    }
    const attemptHistory = await this.attemptsRepository.find({
      where: { deliveryId: id },
      order: { createdAt: 'ASC' },
    });
    const { endpoint: endpointRelation, ...rest } = delivery;
    return {
      ...rest,
      endpoint: endpointRelation,
      attemptHistory,
    } as WebhookDelivery & { attemptHistory: WebhookDeliveryAttempt[] };
  }

  async retryDelivery(id: string): Promise<WebhookDelivery> {
    const delivery = await this.deliveriesRepository.findOne({
      where: { id },
      relations: { endpoint: true },
    });
    if (!delivery) {
      throw new NotFoundException(
        `Webhook delivery with id ${id} was not found`,
      );
    }
    if (!delivery.endpoint?.isActive) {
      throw new ConflictException('Webhook endpoint is disabled');
    }
    delivery.status = 'pending';
    delivery.attempts = 0;
    delivery.generation = (delivery.generation ?? 0) + 1;
    delivery.lastError = null;
    delivery.lastStatusCode = null;
    delivery.lastResponseSnippet = null;
    delivery.nextAttemptAt = null;
    delivery.deliveredAt = null;
    const saved = await this.deliveriesRepository.save(delivery);
    await this.enqueueDelivery(saved, 0, `-r${Date.now()}`);
    return saved;
  }

  async listEvents(): Promise<{
    catalog: readonly string[];
    recent: WebhookEvent[];
  }> {
    const recent = await this.eventsRepository.find({
      order: { createdAt: 'DESC' },
      take: 100,
    });
    return { catalog: WEBHOOK_EVENT_TYPES, recent };
  }

  async dispatch(
    input: DispatchWebhookInput,
  ): Promise<{ eventId: string; queued: number }> {
    if (!input.type || typeof input.type !== 'string') {
      throw new BadRequestException('Webhook event type is required');
    }
    const eventId = input.eventId?.trim() || randomUUID();
    const version = parseEventVersion(input.type);
    const createdAt = new Date();
    const envelope = {
      id: eventId,
      type: input.type,
      version,
      createdAt: createdAt.toISOString(),
      data: input.payload,
    };

    await this.eventsRepository
      .createQueryBuilder()
      .insert()
      .into(WebhookEvent)
      .values({
        id: eventId,
        type: input.type,
        version,
        source: input.source ?? 'internal',
        payload: input.payload as never,
        createdAt,
      })
      .orIgnore()
      .execute();

    const endpoints = await this.endpointsRepository.find({
      where: { isActive: true },
    });
    let queued = 0;
    for (const endpoint of endpoints) {
      if (
        !endpoint.events.includes(input.type) &&
        !endpoint.events.includes('*')
      ) {
        continue;
      }
      let delivery: WebhookDelivery;
      try {
        delivery = await this.deliveriesRepository.save(
          this.deliveriesRepository.create({
            endpointId: endpoint.id,
            eventId,
            eventType: input.type,
            payload: envelope,
            status: 'pending',
            attempts: 0,
            generation: 0,
            lastStatusCode: null,
            lastError: null,
            lastResponseSnippet: null,
            nextAttemptAt: null,
            deliveredAt: null,
          }),
        );
      } catch (error) {
        if (this.isUniqueViolation(error)) {
          continue;
        }
        throw error;
      }
      try {
        await this.enqueueDelivery(delivery, 0, '');
        queued += 1;
      } catch (error) {
        this.logger.error(
          JSON.stringify({
            event: 'webhook.dispatch.enqueue_failed',
            eventId,
            endpointId: endpoint.id,
            deliveryId: delivery.id,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      }
    }
    return { eventId, queued };
  }

  private async enqueueDelivery(
    delivery: WebhookDelivery,
    delayMs: number,
    suffix: string,
  ): Promise<void> {
    const jobId = `webhook-${safeJobPart(delivery.endpointId)}-${safeJobPart(
      delivery.eventId,
    )}-g${delivery.generation ?? 0}-${safeJobPart(suffix || 'initial')}`;
    // Include the delivery generation so stale scheduled jobs cannot affect
    // a manual retry, and avoid ":" because BullMQ rejects custom job IDs with it.
    try {
      await this.queue.add(
        'delivery',
        {
          kind: 'delivery',
          deliveryId: delivery.id,
          generation: delivery.generation ?? 0,
        },
        {
          jobId,
          delay: delayMs > 0 ? delayMs : undefined,
          attempts: 3,
          backoff: { type: 'fixed', delay: 2000 },
          removeOnComplete: 1000,
          removeOnFail: 1000,
        },
      );
    } catch (error) {
      await this.deliveriesRepository
        .update(
          { id: delivery.id },
          {
            status: 'failed',
            lastError: 'Failed to enqueue webhook delivery',
          },
        )
        .catch(() => undefined);
      throw error;
    }
  }

  async executeDelivery(
    deliveryId: string,
    generation?: number,
  ): Promise<void> {
    const lockKey = `webhook:delivery:lock:${deliveryId}`;
    const lockToken = randomUUID();
    const timeoutMs =
      this.configService.get<number>('webhooks.timeoutMs') ?? 10_000;
    const lockTtlSeconds = Math.max(30, Math.ceil((timeoutMs + 15_000) / 1000));
    const locked = await this.redisService.setNx(
      lockKey,
      lockToken,
      lockTtlSeconds,
    );
    if (!locked) {
      throw new Error('Webhook delivery is already being processed');
    }

    try {
      const delivery = await this.deliveriesRepository.findOne({
        where: { id: deliveryId },
        relations: { endpoint: true },
      });
      if (!delivery) {
        this.logger.warn(
          JSON.stringify({ event: 'webhook.delivery.missing', deliveryId }),
        );
        return;
      }
      if (
        generation !== undefined &&
        (delivery.generation ?? 0) !== generation
      ) {
        this.logger.log(
          JSON.stringify({
            event: 'webhook.delivery.stale_generation',
            deliveryId,
            generation,
            currentGeneration: delivery.generation ?? 0,
          }),
        );
        return;
      }
      const endpoint = delivery.endpoint;
      if (!endpoint) {
        delivery.status = 'failed';
        delivery.lastError = 'Webhook endpoint was deleted';
        await this.deliveriesRepository.save(delivery);
        return;
      }
      if (!endpoint.isActive) {
        delivery.status = 'failed';
        delivery.lastError = 'Webhook endpoint is disabled';
        delivery.nextAttemptAt = null;
        await this.deliveriesRepository.save(delivery);
        return;
      }
      if (delivery.status === 'success') {
        return;
      }

      delivery.attempts += 1;
      const attemptNumber = delivery.attempts;
      const startedAt = Date.now();
      const rawBody = JSON.stringify(delivery.payload);
      const timestamp = String(Math.floor(Date.now() / 1000));

      let statusCode: number | null = null;
      let responseSnippet: string | null = null;
      let errorMessage: string | null = null;
      let permanentFailure = false;

      try {
        const target = await this.ssrfValidator.validateTarget(endpoint.url);
        const secret = this.crypto.decrypt(endpoint.secretEncrypted);
        const headers: Record<string, string> = {
          'user-agent': 'Fullstack-Webhooks/1.0',
          'x-webhook-id': delivery.eventId,
          'x-webhook-event': delivery.eventType,
          'x-webhook-timestamp': timestamp,
          'x-webhook-signature': this.crypto.sign(secret, timestamp, rawBody),
        };
        if (
          endpoint.previousSecretEncrypted &&
          endpoint.previousSecretExpiresAt &&
          endpoint.previousSecretExpiresAt.getTime() > Date.now()
        ) {
          try {
            const previousSecret = this.crypto.decrypt(
              endpoint.previousSecretEncrypted,
            );
            headers['x-webhook-signature-previous'] = this.crypto.sign(
              previousSecret,
              timestamp,
              rawBody,
            );
          } catch {
            // Ignore a corrupt previous secret; the current secret is still valid.
          }
        }
        const response = await postJsonPinned(target, rawBody, headers, {
          timeoutMs,
        });
        statusCode = response.statusCode;
        responseSnippet = response.bodySnippet;
        if (statusCode < 200 || statusCode >= 300) {
          errorMessage = `Webhook receiver responded with HTTP ${statusCode}`;
        }
      } catch (error) {
        errorMessage = error instanceof Error ? error.message : String(error);
        if (
          error instanceof SsrfError ||
          error instanceof BadRequestException
        ) {
          permanentFailure = true;
        }
      }

      if (await this.isStaleGeneration(delivery.id, generation)) {
        this.logger.log(
          JSON.stringify({
            event: 'webhook.delivery.stale_generation',
            deliveryId: delivery.id,
            generation,
          }),
        );
        return;
      }

      const durationMs = Date.now() - startedAt;
      await this.attemptsRepository.save(
        this.attemptsRepository.create({
          deliveryId: delivery.id,
          attemptNumber,
          statusCode,
          error: errorMessage,
          durationMs,
          responseSnippet,
        }),
      );

      delivery.lastStatusCode = statusCode;
      delivery.lastResponseSnippet = responseSnippet;
      delivery.lastError = errorMessage;

      if (!errorMessage) {
        delivery.status = 'success';
        delivery.nextAttemptAt = null;
        delivery.deliveredAt = new Date();
        await this.deliveriesRepository.save(delivery);
        this.logger.log(
          JSON.stringify({
            event: 'webhook.delivered',
            deliveryId: delivery.id,
            endpointId: endpoint.id,
            eventType: delivery.eventType,
            attempt: attemptNumber,
            statusCode,
          }),
        );
        return;
      }

      const maxAttempts =
        this.configService.get<number>('webhooks.maxAttempts') ?? 5;
      if (permanentFailure || attemptNumber >= maxAttempts) {
        delivery.status = 'failed';
        delivery.nextAttemptAt = null;
        await this.deliveriesRepository.save(delivery);
        this.logger.warn(
          JSON.stringify({
            event: 'webhook.failed',
            deliveryId: delivery.id,
            endpointId: endpoint.id,
            attempt: attemptNumber,
            error: errorMessage,
          }),
        );
        return;
      }

      const delayMs = webhookBackoffMs(attemptNumber);
      delivery.status = 'pending';
      delivery.nextAttemptAt = new Date(Date.now() + delayMs);
      await this.deliveriesRepository.save(delivery);
      try {
        await this.enqueueDelivery(delivery, delayMs, `-a${attemptNumber + 1}`);
      } catch (error) {
        this.logger.error(
          JSON.stringify({
            event: 'webhook.retry_enqueue_failed',
            deliveryId: delivery.id,
            endpointId: endpoint.id,
            attempt: attemptNumber,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
        return;
      }
      this.logger.warn(
        JSON.stringify({
          event: 'webhook.retry_scheduled',
          deliveryId: delivery.id,
          endpointId: endpoint.id,
          attempt: attemptNumber,
          delayMs,
          error: errorMessage,
        }),
      );
    } finally {
      await this.redisService
        .consumeIfEquals(lockKey, lockToken)
        .catch(() => undefined);
    }
  }

  private async isStaleGeneration(
    id: string,
    generation?: number,
  ): Promise<boolean> {
    if (generation === undefined) {
      return false;
    }
    const current = await this.deliveriesRepository.findOne({
      where: { id },
      select: { id: true, generation: true },
    });
    return !current || (current.generation ?? 0) !== generation;
  }

  async handleIncoming(
    provider: string,
    rawBody: string,
    headers: Record<string, string | string[] | undefined>,
    parsedBody: {
      id?: string;
      eventId?: string;
      type?: string;
      event?: string;
    },
  ): Promise<{ accepted: true; duplicate?: boolean; id?: string }> {
    const providerName = provider.trim().toLowerCase();
    if (!/^[a-z0-9_-]{1,64}$/.test(providerName)) {
      throw new BadRequestException('Unsupported webhook provider');
    }
    if (!rawBody) {
      throw new BadRequestException('Raw request body is required');
    }
    const incomingSecrets =
      this.configService.get<Record<string, string>>(
        'webhooks.incomingSecrets',
      ) ?? {};
    const secret = Object.hasOwn(incomingSecrets, providerName)
      ? incomingSecrets[providerName]
      : this.configService.getOrThrow<string>('webhooks.incomingSecret');
    const timestamp = pickHeader(headers, 'x-webhook-timestamp');
    const signature =
      pickHeader(headers, 'x-webhook-signature') ??
      pickHeader(headers, 'x-signature');
    if (!timestamp) {
      throw new UnauthorizedException('Webhook timestamp is required');
    }
    const valid =
      this.crypto.isTimestampValid(timestamp) &&
      this.crypto.verify(secret, timestamp, rawBody, signature);
    if (!valid) {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    const providerEventId =
      pickHeader(headers, 'x-webhook-event-id')?.trim() ||
      parsedBody.id?.trim() ||
      parsedBody.eventId?.trim() ||
      createHash('sha256').update(rawBody).digest('hex');
    const eventType =
      pickHeader(headers, 'x-webhook-event')?.trim() ||
      parsedBody.type?.trim() ||
      parsedBody.event?.trim() ||
      null;

    let incoming: IncomingWebhookEvent;
    try {
      incoming = await this.incomingRepository.save(
        this.incomingRepository.create({
          provider: providerName,
          providerEventId,
          eventType,
          payload: parsedBody as Record<string, unknown>,
          status: 'received',
          processedAt: null,
          error: null,
        }),
      );
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        return { accepted: true, duplicate: true };
      }
      throw error;
    }

    try {
      await this.queue.add(
        'incoming',
        { kind: 'incoming', incomingId: incoming.id },
        {
          jobId: `webhook-incoming-${safeJobPart(providerName)}-${incoming.id}`,
          attempts: 1,
          removeOnComplete: 1000,
          removeOnFail: 1000,
        },
      );
    } catch (error) {
      await this.incomingRepository
        .delete({ id: incoming.id })
        .catch(async () => {
          await this.incomingRepository
            .update(
              { id: incoming.id },
              {
                status: 'failed',
                error: error instanceof Error ? error.message : String(error),
              },
            )
            .catch(() => undefined);
        });
      throw error;
    }
    return { accepted: true, duplicate: false, id: incoming.id };
  }

  async processIncoming(incomingId: string): Promise<void> {
    const incoming = await this.incomingRepository.findOne({
      where: { id: incomingId },
    });
    if (!incoming || incoming.status === 'processed') {
      return;
    }
    try {
      await this.incomingRepository.update(
        { id: incomingId, status: 'received' },
        {
          status: 'processed',
          processedAt: new Date(),
          error: null,
        },
      );
      this.logger.log(
        JSON.stringify({
          event: 'webhook.incoming.processed',
          provider: incoming.provider,
          providerEventId: incoming.providerEventId,
          eventType: incoming.eventType,
        }),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.incomingRepository
        .update(
          { id: incomingId, status: 'received' },
          { status: 'failed', error: message },
        )
        .catch(() => undefined);
      throw error;
    }
  }

  private normalizeEvents(events: string[]): string[] {
    const unique = [
      ...new Set(events.map((item) => item.trim()).filter(Boolean)),
    ];
    if (unique.length === 0) {
      throw new BadRequestException('At least one event type is required');
    }
    return unique;
  }

  private async findEndpointOrFail(id: string): Promise<WebhookEndpoint> {
    const endpoint = await this.endpointsRepository.findOne({ where: { id } });
    if (!endpoint) {
      throw new NotFoundException(
        `Webhook endpoint with id ${id} was not found`,
      );
    }
    return endpoint;
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === '23505'
    );
  }
}
