import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserRole } from '../users/user-role.enum.js';
import type { User } from '../users/user.entity.js';
import type { UsersService } from '../users/users.service.js';
import type { ChatMessage } from './chat-message.entity.js';
import { ChatService } from './chat.service.js';

const author = {
  id: 2,
  name: 'Regular User',
  email: 'user@example.com',
  role: UserRole.USER,
  isActive: true,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
} as User;

const savedMessage: ChatMessage = {
  id: 9,
  content: 'hello',
  author,
  authorId: author.id,
  createdAt: new Date('2026-01-01T10:00:00.000Z'),
};

describe('ChatService', () => {
  let repository: {
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let usersService: { findById: ReturnType<typeof vi.fn> };
  let service: ChatService;

  beforeEach(() => {
    repository = {
      create: vi.fn((value: Partial<ChatMessage>) => value),
      save: vi.fn(async (value: Partial<ChatMessage>) => ({
        ...value,
        id: savedMessage.id,
        createdAt: savedMessage.createdAt,
      })),
      findOne: vi.fn(async () => savedMessage),
      createQueryBuilder: vi.fn(),
    };
    usersService = {
      findById: vi.fn(async () => author),
    };
    service = new ChatService(
      repository as unknown as Repository<ChatMessage>,
      usersService as unknown as UsersService,
    );
  });

  it('trims content, attaches the author and reloads the saved message', async () => {
    const result = await service.create(author.id, '  hello  ');

    expect(usersService.findById).toHaveBeenCalledWith(author.id);
    expect(repository.create).toHaveBeenCalledWith({
      content: 'hello',
      authorId: author.id,
      author,
    });
    expect(repository.save).toHaveBeenCalled();
    expect(repository.findOne).toHaveBeenCalledWith({
      where: { id: savedMessage.id },
      relations: { author: true },
    });
    expect(result).toBe(savedMessage);
  });

  it.each([[null], [undefined], [123], [''], ['   '], ['x'.repeat(2001)]])(
    'rejects invalid content %p before touching the database',
    async (content) => {
      await expect(service.create(author.id, content)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(usersService.findById).not.toHaveBeenCalled();
      expect(repository.save).not.toHaveBeenCalled();
    },
  );

  it('rejects inactive or missing authors', async () => {
    usersService.findById.mockResolvedValueOnce(null);
    await expect(service.create(404, 'hello')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    usersService.findById.mockResolvedValueOnce(
      Object.assign({}, author, { isActive: false }),
    );
    await expect(service.create(author.id, 'hello')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    expect(repository.save).not.toHaveBeenCalled();
  });

  it('lists messages newest first with pagination metadata and authors', async () => {
    const builder = {
      leftJoinAndSelect: vi.fn(),
      orderBy: vi.fn(),
      addOrderBy: vi.fn(),
      skip: vi.fn(),
      take: vi.fn(),
      getManyAndCount: vi.fn(async () => [[savedMessage], 3]),
    };
    builder.leftJoinAndSelect.mockReturnValue(builder);
    builder.orderBy.mockReturnValue(builder);
    builder.addOrderBy.mockReturnValue(builder);
    builder.skip.mockReturnValue(builder);
    builder.take.mockReturnValue(builder);
    repository.createQueryBuilder.mockReturnValue(builder);

    const result = await service.findAll({ page: 2, limit: 2 });

    expect(repository.createQueryBuilder).toHaveBeenCalledWith('message');
    expect(builder.leftJoinAndSelect).toHaveBeenCalledWith(
      'message.author',
      'author',
    );
    expect(builder.orderBy).toHaveBeenCalledWith('message.createdAt', 'DESC');
    expect(builder.addOrderBy).toHaveBeenCalledWith('message.id', 'DESC');
    expect(builder.skip).toHaveBeenCalledWith(2);
    expect(builder.take).toHaveBeenCalledWith(2);
    expect(result).toEqual({
      items: [savedMessage],
      meta: {
        page: 2,
        limit: 2,
        total: 3,
        totalPages: 2,
        hasNextPage: false,
        hasPreviousPage: true,
      },
    });
  });
});
