import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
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
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly passwordService: PasswordService,
    private readonly redisService: RedisService,
  ) {}

  async findById(id: number): Promise<User | null> {
    return this.usersRepository.findOne({ where: { id } });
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
    const user = this.usersRepository.create({
      name: input.name,
      email,
      passwordHash,
      role: input.role ?? UserRole.USER,
      isActive: true,
    });
    const saved = await this.usersRepository.save(user);

    // Reload without the password hash, which is excluded by default.
    return this.findByIdOrFail(saved.id);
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

    const user = await this.findByIdOrFail(id);

    if (dto.email && dto.email.toLowerCase() !== user.email) {
      const existing = await this.findByEmail(dto.email);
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

    if (dto.password) {
      user.passwordHash = await this.passwordService.hash(dto.password);
    }

    await this.ensureAtLeastOneActiveAdmin(user);

    const saved = await this.usersRepository.save(user);
    if (dto.password || dto.isActive === false) {
      await this.redisService.del(`${REFRESH_TOKEN_PREFIX}${id}`);
    }
    return this.findByIdOrFail(saved.id);
  }

  async updateProfile(id: number, dto: UpdateProfileDto): Promise<User> {
    const user = await this.findByIdOrFail(id);
    if (dto.name !== undefined) {
      user.name = dto.name;
    }

    const saved = await this.usersRepository.save(user);
    return this.findByIdOrFail(saved.id);
  }

  async deactivate(id: number, actingUserId: number): Promise<User> {
    if (id === actingUserId) {
      throw new BadRequestException('You cannot deactivate your own account');
    }

    const user = await this.findByIdOrFail(id);
    user.isActive = false;
    await this.ensureAtLeastOneActiveAdmin(user);

    const saved = await this.usersRepository.save(user);
    await this.redisService.del(`${REFRESH_TOKEN_PREFIX}${id}`);
    return this.findByIdOrFail(saved.id);
  }

  private async ensureAtLeastOneActiveAdmin(user: User): Promise<void> {
    const existing = await this.usersRepository.findOne({
      where: { id: user.id },
    });
    const wasActiveAdmin =
      existing?.role === UserRole.ADMIN && existing.isActive;
    const remainsActiveAdmin = user.role === UserRole.ADMIN && user.isActive;

    if (!wasActiveAdmin || remainsActiveAdmin) {
      return;
    }

    const activeAdmins = await this.usersRepository.count({
      where: { role: UserRole.ADMIN, isActive: true },
    });

    if (activeAdmins <= 1) {
      throw new BadRequestException(
        'The system must keep at least one active admin',
      );
    }
  }
}
