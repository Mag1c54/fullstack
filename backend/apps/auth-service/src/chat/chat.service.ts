import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { PaginationQueryDto } from '@app/common/common/dto/pagination-query.dto.js';
import {
  buildPaginationMeta,
  calculateSkip,
} from '@app/common/common/utils/pagination.js';
import type { PaginationMeta } from '@app/common/common/utils/pagination.js';
import { UsersService } from '../users/users.service.js';
import { ChatMessage } from './chat-message.entity.js';
import { MAX_CHAT_MESSAGE_LENGTH } from './chat.constants.js';

@Injectable()
export class ChatService {
  constructor(
    @InjectRepository(ChatMessage)
    private readonly messagesRepository: Repository<ChatMessage>,
    private readonly usersService: UsersService,
  ) {}

  async create(userId: number, content: unknown): Promise<ChatMessage> {
    const normalized = this.normalizeContent(content);
    const author = await this.usersService.findById(userId);
    if (!author || !author.isActive) {
      throw new UnauthorizedException('The user no longer has access');
    }

    const message = this.messagesRepository.create({
      content: normalized,
      authorId: author.id,
      author,
    });
    const saved = await this.messagesRepository.save(message);
    return this.findOne(saved.id);
  }

  async findAll(
    query: PaginationQueryDto,
  ): Promise<{ items: ChatMessage[]; meta: PaginationMeta }> {
    const builder = this.messagesRepository
      .createQueryBuilder('message')
      .leftJoinAndSelect('message.author', 'author')
      .orderBy('message.createdAt', 'DESC')
      .addOrderBy('message.id', 'DESC')
      .skip(calculateSkip(query.page, query.limit))
      .take(query.limit);

    const [items, total] = await builder.getManyAndCount();
    return {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async findOne(id: number): Promise<ChatMessage> {
    const message = await this.messagesRepository.findOne({
      where: { id },
      relations: { author: true },
    });
    if (!message) {
      throw new NotFoundException(`Chat message with id ${id} was not found`);
    }
    return message;
  }

  private normalizeContent(content: unknown): string {
    if (typeof content !== 'string') {
      throw new BadRequestException('Message content must be a string');
    }

    const normalized = content.trim();
    if (
      normalized.length === 0 ||
      normalized.length > MAX_CHAT_MESSAGE_LENGTH
    ) {
      throw new BadRequestException(
        `Message content must be between 1 and ${MAX_CHAT_MESSAGE_LENGTH} characters`,
      );
    }

    return normalized;
  }
}
