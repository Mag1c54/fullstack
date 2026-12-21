import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  buildPaginationMeta,
  calculateSkip,
} from '@app/common/common/utils/pagination.js';
import type { PaginationMeta } from '@app/common/common/utils/pagination.js';
import { AuditLog } from './audit-log.entity.js';
import type { QueryAuditLogsDto } from './dto/query-audit-logs.dto.js';

export interface AuditEvent {
  action: string;
  actorId?: number | null;
  entityType?: string | null;
  entityId?: string | number | null;
  requestId?: string | null;
  metadata?: Record<string, unknown> | null;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger('Audit');

  constructor(
    @InjectRepository(AuditLog)
    private readonly auditLogsRepository: Repository<AuditLog>,
  ) {}

  /**
   * Persists an important business event. Audit persistence must never break
   * the operation it describes, so failures are logged and swallowed.
   */
  async log(event: AuditEvent): Promise<void> {
    try {
      const log = this.auditLogsRepository.create({
        action: event.action,
        actorId: event.actorId ?? null,
        entityType: event.entityType ?? null,
        entityId:
          event.entityId === undefined || event.entityId === null
            ? null
            : String(event.entityId),
        requestId: event.requestId ?? null,
        metadata: event.metadata ?? null,
      });
      await this.auditLogsRepository.save(log);
      const metadata = event.metadata ?? {};
      this.logger.log(
        JSON.stringify({
          event: event.action,
          actorId: event.actorId ?? undefined,
          entityType: event.entityType ?? undefined,
          entityId: event.entityId ?? undefined,
          requestId: event.requestId ?? undefined,
          ...metadata,
        }),
      );
    } catch (error) {
      this.logger.error(
        JSON.stringify({
          event: 'audit.write_failed',
          action: event.action,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }

  async findAll(query: QueryAuditLogsDto): Promise<{
    items: AuditLog[];
    meta: PaginationMeta;
  }> {
    const builder = this.auditLogsRepository.createQueryBuilder('log');

    if (query.action) {
      builder.andWhere('log.action = :action', { action: query.action });
    }

    if (query.entityType) {
      builder.andWhere('log.entityType = :entityType', {
        entityType: query.entityType,
      });
    }

    if (query.actorId !== undefined) {
      builder.andWhere('log.actorId = :actorId', { actorId: query.actorId });
    }

    if (query.dateFrom) {
      builder.andWhere('log.createdAt >= :dateFrom', {
        dateFrom: query.dateFrom,
      });
    }

    if (query.dateTo) {
      builder.andWhere('log.createdAt <= :dateTo', { dateTo: query.dateTo });
    }

    if (query.search) {
      builder.andWhere(
        '(log.action ILIKE :search OR log.entityType ILIKE :search)',
        {
          search: `%${query.search}%`,
        },
      );
    }

    builder
      .orderBy(
        `log.${query.sortBy}`,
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
}
