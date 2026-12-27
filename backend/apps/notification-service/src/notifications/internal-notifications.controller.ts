import {
  Body,
  Controller,
  Headers,
  Post,
  UnauthorizedException,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import { timingSafeStringEqual } from '@app/common/common/security/constant-time.js';
import { CreateNotificationDto } from './dto/create-notification.dto.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('Internal Notifications')
@Controller({ path: 'internal/notifications', version: VERSION_NEUTRAL })
export class InternalNotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Post()
  @ApiOperation({
    summary: 'Create a notification for a user (service-to-service)',
  })
  async create(
    @Headers('x-internal-token') token: string | undefined,
    @Body() dto: CreateNotificationDto,
  ) {
    const expected = this.configService.getOrThrow<string>(
      'security.internalApiKey',
    );
    if (!expected || !timingSafeStringEqual(token, expected)) {
      throw new UnauthorizedException('Invalid internal token');
    }
    const data = await this.notificationsService.createNotification({
      userId: dto.userId,
      type: dto.type,
      title: dto.title,
      body: dto.body,
      data: dto.data ?? null,
      dedupeKey: dto.dedupeKey,
    });
    return { data };
  }
}
