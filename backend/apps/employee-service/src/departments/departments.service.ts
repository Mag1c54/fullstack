import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { buildPaginationMeta, calculateSkip } from '@app/common/common/utils/pagination.js';
import type { PaginationMeta } from '@app/common/common/utils/pagination.js';
import { RedisService } from '@app/common/redis/redis.service.js';
import {
  CACHE_TTL_SECONDS,
  DEPARTMENT_CACHE_PREFIX,
  DEPARTMENTS_LIST_CACHE_PREFIX,
} from '@app/common/redis/redis.constants.js';
import { Department } from './department.entity.js';
import type { CreateDepartmentDto } from './dto/create-department.dto.js';
import type { QueryDepartmentsDto } from './dto/query-departments.dto.js';
import type { UpdateDepartmentDto } from './dto/update-department.dto.js';

@Injectable()
export class DepartmentsService {
  private readonly logger = new Logger('Departments');

  constructor(
    @InjectRepository(Department)
    private readonly departmentsRepository: Repository<Department>,
    private readonly redisService: RedisService,
  ) {}

  async create(dto: CreateDepartmentDto): Promise<Department> {
    const name = dto.name.trim();
    const existing = await this.departmentsRepository.findOne({ where: { name } });
    if (existing) {
      throw new ConflictException('A department with this name already exists');
    }

    const department = this.departmentsRepository.create({
      name,
      description: dto.description ?? null,
      isActive: dto.isActive ?? true,
    });
    const saved = await this.departmentsRepository.save(department);
    await this.invalidateListCache();
    return saved;
  }

  async findAll(query: QueryDepartmentsDto): Promise<{ items: Department[]; meta: PaginationMeta }> {
    const cacheKey = this.buildListCacheKey(query);
    const cached = await this.redisService.get<{ items: Department[]; meta: PaginationMeta }>(cacheKey);
    if (cached) {
      this.logger.log(JSON.stringify({ event: 'cache.hit', scope: 'departments.list', key: cacheKey }));
      return cached;
    }

    this.logger.log(JSON.stringify({ event: 'cache.miss', scope: 'departments.list', key: cacheKey }));

    const builder = this.departmentsRepository.createQueryBuilder('department');

    if (query.search) {
      builder.andWhere('(department.name ILIKE :search OR department.description ILIKE :search)', {
        search: `%${query.search}%`,
      });
    }

    if (query.isActive !== undefined) {
      builder.andWhere('department.isActive = :isActive', { isActive: query.isActive });
    }

    builder
      .orderBy(`department.${query.sortBy}`, query.order.toUpperCase() as 'ASC' | 'DESC')
      .skip(calculateSkip(query.page, query.limit))
      .take(query.limit);

    const [items, total] = await builder.getManyAndCount();
    const result = { items, meta: buildPaginationMeta(query.page, query.limit, total) };
    await this.redisService.set(cacheKey, result, CACHE_TTL_SECONDS);
    return result;
  }

  async findOne(id: number): Promise<Department> {
    const cacheKey = `${DEPARTMENT_CACHE_PREFIX}${id}`;
    const cached = await this.redisService.get<Department>(cacheKey);
    if (cached) {
      this.logger.log(JSON.stringify({ event: 'cache.hit', scope: 'departments.item', id }));
      return cached;
    }

    this.logger.log(JSON.stringify({ event: 'cache.miss', scope: 'departments.item', id }));
    const department = await this.departmentsRepository.findOne({ where: { id } });
    if (!department) {
      throw new NotFoundException(`Department with id ${id} was not found`);
    }

    await this.redisService.set(cacheKey, department, CACHE_TTL_SECONDS);
    return department;
  }

  async update(id: number, dto: UpdateDepartmentDto): Promise<Department> {
    const department = await this.findEntityOrFail(id);

    if (dto.name && dto.name.trim() !== department.name) {
      const existing = await this.departmentsRepository.findOne({ where: { name: dto.name.trim() } });
      if (existing && existing.id !== id) {
        throw new ConflictException('A department with this name already exists');
      }
      department.name = dto.name.trim();
    }

    if (dto.description !== undefined) {
      department.description = dto.description ?? null;
    }
    if (dto.isActive !== undefined) {
      department.isActive = dto.isActive;
    }

    const saved = await this.departmentsRepository.save(department);
    await this.invalidate(id);
    return saved;
  }

  async remove(id: number): Promise<Department> {
    const department = await this.findEntityOrFail(id);
    // Soft delete for consistency with the rest of the project.
    department.isActive = false;
    const saved = await this.departmentsRepository.save(department);
    await this.invalidate(id);
    return saved;
  }

  async findEntityOrFail(id: number): Promise<Department> {
    const department = await this.departmentsRepository.findOne({ where: { id } });
    if (!department) {
      throw new NotFoundException(`Department with id ${id} was not found`);
    }
    return department;
  }

  private buildListCacheKey(query: QueryDepartmentsDto): string {
    const normalized = {
      page: query.page,
      limit: query.limit,
      order: query.order,
      sortBy: query.sortBy,
      search: query.search ?? '',
      isActive: query.isActive ?? '',
    };
    return `${DEPARTMENTS_LIST_CACHE_PREFIX}${JSON.stringify(normalized)}`;
  }

  private async invalidate(id: number): Promise<void> {
    await this.redisService.del(`${DEPARTMENT_CACHE_PREFIX}${id}`);
    this.logger.log(JSON.stringify({ event: 'cache.invalidated', scope: 'departments.item', id }));
    await this.invalidateListCache();
  }

  private async invalidateListCache(): Promise<void> {
    await this.redisService.delByPrefix(DEPARTMENTS_LIST_CACHE_PREFIX);
    this.logger.log(JSON.stringify({ event: 'cache.invalidated', scope: 'departments.list' }));
  }
}
