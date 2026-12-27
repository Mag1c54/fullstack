import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { PasswordService } from '@app/common/common/security/password.service.js';
import {
  buildPaginationMeta,
  calculateSkip,
} from '@app/common/common/utils/pagination.js';
import { REFRESH_TOKEN_PREFIX } from '@app/common/redis/redis.constants.js';
import { RedisService } from '@app/common/redis/redis.service.js';
import type { PaginationMeta } from '@app/common/common/utils/pagination.js';
import type { CreateUserDto } from './dto/create-user.dto.js';
import type { QueryUsersDto } from './dto/query-users.dto.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';
import { User } from './user.entity.js';
import { UserRole } from './user-role.enum.js';

export interface CreateUserInput {
  name: string;
  email: string;
  password: string;
  role?: UserRole;
  phone?: string | null;
  passwordSet?: boolean;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly passwordService: PasswordService,
    private readonly redisService: RedisService,
    private readonly dataSource: DataSource,
  ) {}

  async findById(id: number): Promise<User | null> {
    return this.usersRepository.findOne({ where: { id } });
  }

  async findByIdWithPassword(id: number): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :id', { id })
      .getOne();
  }

  async findByIdOrFail(id: number): Promise<User> {
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException(`User with id ${id} was not found`);
    }

    return user;
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { email: email.toLowerCase() },
    });
  }

  async findByEmailWithPassword(email: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email: email.toLowerCase() })
      .getOne();
  }

  async create(input: CreateUserInput | CreateUserDto): Promise<User> {
    const email = input.email.toLowerCase();
    const existing = await this.findByEmail(email);
    if (existing) {
      throw new ConflictException('A user with this email already exists');
    }

    const passwordHash = await this.passwordService.hash(input.password);
    const passwordSet =
      'passwordSet' in input && input.passwordSet !== undefined
        ? input.passwordSet
        : true;
    const user = this.usersRepository.create({
      name: input.name,
      email,
      passwordHash,
      role: input.role ?? UserRole.USER,
      isActive: true,
      passwordSet,
      phone: input.phone ?? null,
    });
    const saved = await this.usersRepository.save(user);

    // Reload without the password hash, which is excluded by default.
    return this.findByIdOrFail(saved.id);
  }

  async findAudience(filter: {
    roles?: string[];
    activeOnly?: boolean;
  }): Promise<
    Array<{ id: number; email: string; name: string; phone: string | null }>
  > {
    const builder = this.usersRepository
      .createQueryBuilder('user')
      .select(['user.id', 'user.email', 'user.name', 'user.phone']);

    if (filter.roles && filter.roles.length > 0) {
      builder.andWhere('user.role IN (:...roles)', { roles: filter.roles });
    }
    if (filter.activeOnly !== false) {
      builder.andWhere('user.isActive = true');
    }
    builder.orderBy('user.id', 'ASC').limit(10_000);

    const users = await builder.getMany();
    return users.map((user) => ({
      id: user.id,
      email: user.email,
      name: user.name,
      phone: user.phone ?? null,
    }));
  }

  async findAll(
    query: QueryUsersDto,
  ): Promise<{ items: User[]; meta: PaginationMeta }> {
    const builder = this.usersRepository.createQueryBuilder('user');

    if (query.search) {
      builder.andWhere(
        '(user.name ILIKE :search OR user.email ILIKE :search)',
        {
          search: `%${query.search}%`,
        },
      );
    }

    if (query.role) {
      builder.andWhere('user.role = :role', { role: query.role });
    }

    if (query.isActive !== undefined) {
      builder.andWhere('user.isActive = :isActive', {
        isActive: query.isActive,
      });
    }

    builder
      .orderBy(
        `user.${query.sortBy}`,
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

  async update(
    id: number,
    dto: UpdateUserDto,
    actingUserId?: number,
  ): Promise<User> {
    if (
      dto.isActive === false &&
      actingUserId !== undefined &&
      id === actingUserId
    ) {
      throw new BadRequestException('You cannot deactivate your own account');
    }

    const passwordHash = dto.password
      ? await this.passwordService.hash(dto.password)
      : undefined;

    const savedId = await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(User);
      const user = await repository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) {
        throw new NotFoundException(`User with id ${id} was not found`);
      }
      const wasActiveAdmin = user.role === UserRole.ADMIN && user.isActive;

      if (dto.email && dto.email.toLowerCase() !== user.email) {
        const existing = await repository.findOne({
          where: { email: dto.email.toLowerCase() },
        });
        if (existing && existing.id !== id) {
          throw new ConflictException('A user with this email already exists');
        }
        user.email = dto.email.toLowerCase();
      }

      if (dto.name !== undefined) {
        user.name = dto.name;
      }

      if (dto.role !== undefined) {
        user.role = dto.role;
      }

      if (dto.isActive !== undefined) {
        user.isActive = dto.isActive;
      }

      if (passwordHash !== undefined) {
        user.passwordHash = passwordHash;
        user.passwordSet = true;
      }

      const remainsActiveAdmin = user.role === UserRole.ADMIN && user.isActive;
      await this.ensureAtLeastOneActiveAdmin(
        manager,
        user.id,
        wasActiveAdmin && !remainsActiveAdmin,
      );

      const saved = await repository.save(user);
      return saved.id;
    });

    if (dto.password || dto.isActive === false) {
      await this.redisService.del(`${REFRESH_TOKEN_PREFIX}${id}`);
    }
    return this.findByIdOrFail(savedId);
  }

  async updateProfile(id: number, dto: UpdateProfileDto): Promise<User> {
    const user = await this.findByIdOrFail(id);
    if (dto.name !== undefined) {
      user.name = dto.name;
    }
    if (dto.phone !== undefined) {
      user.phone = dto.phone?.trim() ? dto.phone.trim() : null;
    }

    const saved = await this.usersRepository.save(user);
    return this.findByIdOrFail(saved.id);
  }

  async deactivate(id: number, actingUserId: number): Promise<User> {
    if (id === actingUserId) {
      throw new BadRequestException('You cannot deactivate your own account');
    }

    const savedId = await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(User);
      const user = await repository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) {
        throw new NotFoundException(`User with id ${id} was not found`);
      }
      const wasActiveAdmin = user.role === UserRole.ADMIN && user.isActive;
      user.isActive = false;
      await this.ensureAtLeastOneActiveAdmin(manager, user.id, wasActiveAdmin);
      const saved = await repository.save(user);
      return saved.id;
    });

    await this.redisService.del(`${REFRESH_TOKEN_PREFIX}${id}`);
    return this.findByIdOrFail(savedId);
  }

  /**
   * Locks active admin rows so two concurrent demotions/deactivations cannot
   * both pass the check, then verifies at least one other active admin remains.
   */
  private async ensureAtLeastOneActiveAdmin(
    manager: EntityManager,
    userId: number,
    adminRemoved: boolean,
  ): Promise<void> {
    if (!adminRemoved) {
      return;
    }
    const activeAdmins = await manager
      .getRepository(User)
      .createQueryBuilder('u')
      .setLock('pessimistic_write')
      .where('u.role = :role', { role: UserRole.ADMIN })
      .andWhere('u.isActive = true')
      .orderBy('u.id', 'ASC')
      .getMany();
    const others = activeAdmins.filter((admin) => admin.id !== userId);
    if (others.length === 0) {
      throw new BadRequestException(
        'The system must keep at least one active admin',
      );
    }
  }
}
