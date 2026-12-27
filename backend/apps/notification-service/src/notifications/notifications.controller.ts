import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Sse,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Observable } from 'rxjs';
import { IsNull, Repository } from 'typeorm';
import {
  buildPaginationMeta,
  calculateSkip,
} from '@app/common/common/utils/pagination.js';
import { QueryNotificationsDto } from './dto/query-notifications.dto.js';
import {
  PreferenceItemDto,
  UpdatePreferencesDto,
} from './dto/update-preferences.dto.js';
import { NotificationPreference } from './notification-preference.entity.js';
import { Notification } from './notification.entity.js';
import { NotificationsStreamService } from './notifications-stream.service.js';

function requireUserId(request: Request): number {
  const header = request.headers['x-user-id'];
  const raw = Array.isArray(header) ? header[0] : header;
  const userId = Number(raw);
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new UnauthorizedException('Authentication is required');
  }
  return userId;
}

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller({ path: 'notifications', version: '1' })
export class NotificationsController {
  constructor(
    private readonly streamService: NotificationsStreamService,
    @InjectRepository(Notification)
    private readonly notificationsRepository: Repository<Notification>,
    @InjectRepository(NotificationPreference)
    private readonly preferencesRepository: Repository<NotificationPreference>,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List current user notifications' })
  async findAll(
    @Req() request: Request,
    @Query() query: QueryNotificationsDto,
  ) {
    const userId = requireUserId(request);
    const builder = this.notificationsRepository
      .createQueryBuilder('notification')
      .where('notification.userId = :userId', { userId });

    if (query.unreadOnly) {
      builder.andWhere('notification.readAt IS NULL');
    }
    if (query.type) {
      builder.andWhere('notification.type = :type', { type: query.type });
    }

    builder
      .orderBy('notification.createdAt', 'DESC')
      .skip(calculateSkip(query.page, query.limit))
      .take(query.limit);

    const [data, total] = await builder.getManyAndCount();
    return {
      data,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Unread notifications count for current user' })
  async unreadCount(@Req() request: Request) {
    const userId = requireUserId(request);
    const count = await this.notificationsRepository.count({
      where: { userId, readAt: IsNull() },
    });
    return { data: { count } };
  }

  @Get('preferences')
  @ApiOperation({ summary: 'Get notification channel preferences' })
  async getPreferences(@Req() request: Request) {
    const userId = requireUserId(request);
    const data = await this.preferencesRepository.find({
      where: { userId },
      order: { type: 'ASC', channel: 'ASC' },
    });
    return { data };
  }

  @Patch('preferences')
  @ApiOperation({ summary: 'Upsert notification channel preferences' })
  async updatePreferences(
    @Req() request: Request,
    @Body() dto: UpdatePreferencesDto,
  ) {
    const userId = requireUserId(request);
    const deduplicated = new Map<string, PreferenceItemDto>();
    for (const item of dto.preferences) {
      const type = item.type.trim();
      deduplicated.set(`${type}\u0000${item.channel}`, {
        type,
        channel: item.channel,
        enabled: item.enabled,
      });
    }
    const items = [...deduplicated.values()];
    if (items.length === 0) {
      return { data: [] };
    }
    const saved = await this.preferencesRepository.manager.transaction(
      async (manager) => {
        const repository = manager.getRepository(NotificationPreference);
        await repository.upsert(
          items.map((item) => ({
            userId,
            type: item.type,
            channel: item.channel,
            enabled: item.enabled,
          })),
          ['userId', 'type', 'channel'],
        );
        return repository.find({
          where: items.map((item) => ({
            userId,
            type: item.type,
            channel: item.channel,
          })),
          order: { type: 'ASC', channel: 'ASC' },
        });
      },
    );
    return { data: saved };
  }

  @Sse('stream')
  @ApiOperation({ summary: 'SSE stream of notifications for the current user' })
  stream(@Req() request: Request): Observable<{
    type: string;
    data: string | Record<string, unknown>;
  }> {
    const userId = requireUserId(request);
    return this.streamService.streamFor(userId);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark a notification as read' })
  async markRead(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const userId = requireUserId(request);
    const notification = await this.notificationsRepository.findOne({
      where: { id, userId },
    });
    if (!notification) {
      return { data: null };
    }
    if (!notification.readAt) {
      notification.readAt = new Date();
      await this.notificationsRepository.save(notification);
      this.streamService.emitRead(
        userId,
        id,
        notification.readAt.toISOString(),
      );
    }
    return { data: notification };
  }

  @Post('read-all')
  @ApiOperation({ summary: 'Mark all current user notifications as read' })
  async markAllRead(@Req() request: Request) {
    const userId = requireUserId(request);
    const unread = await this.notificationsRepository.find({
      where: { userId, readAt: IsNull() },
      select: { id: true },
    });
    const readAt = new Date();
    const result = await this.notificationsRepository
      .createQueryBuilder()
      .update(Notification)
      .set({ readAt })
      .where('user_id = :userId AND read_at IS NULL', { userId })
      .execute();
    for (const notification of unread) {
      this.streamService.emitRead(
        userId,
        notification.id,
        readAt.toISOString(),
      );
    }
    return { data: { updated: result.affected ?? 0 } };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete own notification' })
  async remove(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const userId = requireUserId(request);
    const notification = await this.notificationsRepository.findOne({
      where: { id, userId },
      select: { id: true },
    });
    if (!notification) {
      return { data: { success: true } };
    }
    await this.notificationsRepository.delete({ id, userId });
    this.streamService.emitRead(userId, id, new Date().toISOString());
    return { data: { success: true } };
  }
}
