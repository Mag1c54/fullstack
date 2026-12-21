import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '@app/common/common/decorators/current-user.decorator.js';
import { PaginationQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import type { AuthenticatedUser } from '@app/common/common/interfaces/authenticated-user.interface.js';
import { ChatGateway } from './chat.gateway.js';
import { ChatService } from './chat.service.js';
import { CreateMessageDto } from './dto/create-message.dto.js';

@ApiTags('Chat')
@ApiBearerAuth()
@Controller({ path: 'chat/messages', version: '1' })
export class ChatController {
  constructor(
    private readonly chatService: ChatService,
    private readonly chatGateway: ChatGateway,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List persisted chat messages (newest first)' })
  @ApiOkResponse({
    description: 'Paginated list of chat messages with authors',
  })
  async findAll(@Query() query: PaginationQueryDto) {
    const result = await this.chatService.findAll(query);
    return { data: result.items, meta: result.meta };
  }

  @Post()
  @ApiOperation({
    summary: 'Create a chat message and broadcast it over Socket.IO',
  })
  @ApiCreatedResponse({ description: 'Created chat message' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateMessageDto,
  ) {
    const message = await this.chatService.create(user.id, dto.content);
    this.chatGateway.broadcastMessage(message);
    return { data: message };
  }
}
