import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  buildPaginationMeta,
  calculateSkip,
} from '../common/utils/pagination.js';
import type { PaginationMeta } from '../common/utils/pagination.js';
import { DepartmentsService } from '../departments/departments.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RedisService } from '../redis/redis.service.js';
import {
  CACHE_TTL_SECONDS,
  EMPLOYEE_CACHE_PREFIX,
  EMPLOYEES_LIST_CACHE_PREFIX,
} from '../redis/redis.constants.js';
import { Employee } from './employee.entity.js';
import type { CreateEmployeeDto } from './dto/create-employee.dto.js';
import type { QueryEmployeesDto } from './dto/query-employees.dto.js';
import type { UpdateEmployeeDto } from './dto/update-employee.dto.js';

@Injectable()
export class EmployeesService {
  private readonly logger = new Logger('Employees');

  constructor(
    @InjectRepository(Employee)
    private readonly employeesRepository: Repository<Employee>,
    private readonly departmentsService: DepartmentsService,
    private readonly redisService: RedisService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async create(dto: CreateEmployeeDto): Promise<Employee> {
    const existing = await this.employeesRepository.findOne({
      where: { email: dto.email.toLowerCase() },
    });
    if (existing) {
      throw new ConflictException('An employee with this email already exists');
    }

    const department = dto.departmentId
      ? await this.departmentsService.findEntityOrFail(dto.departmentId)
      : null;

    const employee = this.employeesRepository.create({
      name: dto.name,
      email: dto.email.toLowerCase(),
      position: dto.position ?? null,
      salary: dto.salary ?? null,
      status: dto.status,
      department,
      imageKey: null,
    });

    const saved = await this.employeesRepository.save(employee);
    await this.invalidateListCache();
    this.logger.log(
      JSON.stringify({ event: 'employee.created', employeeId: saved.id }),
    );

    await this.notificationsService.enqueue({
      type: 'employee.created',
      employeeId: saved.id,
      email: saved.email,
    });

    return this.findOne(saved.id);
  }

  async findAll(
    query: QueryEmployeesDto,
  ): Promise<{ items: Employee[]; meta: PaginationMeta }> {
    const cacheKey = this.buildListCacheKey(query);
    const cached = await this.redisService.get<{
      items: Employee[];
      meta: PaginationMeta;
    }>(cacheKey);
    if (cached) {
      this.logger.log(
        JSON.stringify({
          event: 'cache.hit',
          scope: 'employees.list',
          key: cacheKey,
        }),
      );
      return cached;
    }

    this.logger.log(
      JSON.stringify({
        event: 'cache.miss',
        scope: 'employees.list',
        key: cacheKey,
      }),
    );

    const builder = this.employeesRepository
      .createQueryBuilder('employee')
      .leftJoinAndSelect('employee.department', 'department');

    if (query.search) {
      builder.andWhere(
        '(employee.name ILIKE :search OR employee.email ILIKE :search)',
        {
          search: `%${query.search}%`,
        },
      );
    }

    if (query.status) {
      builder.andWhere('employee.status = :status', { status: query.status });
    }

    if (query.departmentId !== undefined) {
      builder.andWhere('department.id = :departmentId', {
        departmentId: query.departmentId,
      });
    } else if (query.department) {
      builder.andWhere('department.name ILIKE :departmentName', {
        departmentName: `%${query.department}%`,
      });
    }

    builder
      .orderBy(
        `employee.${query.sortBy}`,
        query.order.toUpperCase() as 'ASC' | 'DESC',
      )
      .skip(calculateSkip(query.page, query.limit))
      .take(query.limit);

    const [items, total] = await builder.getManyAndCount();
    const result = {
      items,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
    await this.redisService.set(cacheKey, result, CACHE_TTL_SECONDS);
    return result;
  }

  async findOne(id: number): Promise<Employee> {
    const cacheKey = `${EMPLOYEE_CACHE_PREFIX}${id}`;
    const cached = await this.redisService.get<Employee>(cacheKey);
    if (cached) {
      this.logger.log(
        JSON.stringify({ event: 'cache.hit', scope: 'employees.item', id }),
      );
      return cached;
    }

    this.logger.log(
      JSON.stringify({ event: 'cache.miss', scope: 'employees.item', id }),
    );
    const employee = await this.employeesRepository.findOne({
      where: { id },
      relations: { department: true },
    });

    if (!employee) {
      throw new NotFoundException(`Employee with id ${id} was not found`);
    }

    await this.redisService.set(cacheKey, employee, CACHE_TTL_SECONDS);
    return employee;
  }

  async update(id: number, dto: UpdateEmployeeDto): Promise<Employee> {
    const employee = await this.findEntityOrFail(id);

    if (dto.email && dto.email.toLowerCase() !== employee.email) {
      const existing = await this.employeesRepository.findOne({
        where: { email: dto.email.toLowerCase() },
      });
      if (existing && existing.id !== id) {
        throw new ConflictException(
          'An employee with this email already exists',
        );
      }
      employee.email = dto.email.toLowerCase();
    }

    if (dto.name !== undefined) employee.name = dto.name;
    if (dto.position !== undefined) employee.position = dto.position ?? null;
    if (dto.salary !== undefined) employee.salary = dto.salary ?? null;
    if (dto.status !== undefined) employee.status = dto.status;

    if (dto.departmentId !== undefined) {
      employee.department = await this.departmentsService.findEntityOrFail(
        dto.departmentId,
      );
    }

    const saved = await this.employeesRepository.save(employee);
    await this.invalidate(id);
    this.logger.log(
      JSON.stringify({ event: 'employee.updated', employeeId: saved.id }),
    );

    await this.notificationsService.enqueue({
      type: 'employee.updated',
      employeeId: saved.id,
    });
    return this.findOne(saved.id);
  }

  async remove(id: number): Promise<{ deleted: true; id: number }> {
    const employee = await this.findEntityOrFail(id);
    await this.employeesRepository.remove(employee);
    await this.invalidate(id);
    this.logger.log(
      JSON.stringify({ event: 'employee.deleted', employeeId: id }),
    );
    return { deleted: true, id };
  }

  async findEntityOrFail(id: number): Promise<Employee> {
    const employee = await this.employeesRepository.findOne({
      where: { id },
      relations: { department: true },
    });
    if (!employee) {
      throw new NotFoundException(`Employee with id ${id} was not found`);
    }
    return employee;
  }

  async setImageKey(id: number, imageKey: string | null): Promise<Employee> {
    const employee = await this.findEntityOrFail(id);
    employee.imageKey = imageKey;
    await this.employeesRepository.save(employee);
    await this.invalidate(id);
    return this.findOne(id);
  }

  private buildListCacheKey(query: QueryEmployeesDto): string {
    // Only query params that affect the result are included, in a stable shape.
    const normalized = {
      page: query.page,
      limit: query.limit,
      order: query.order,
      sortBy: query.sortBy,
      search: query.search ?? '',
      department: query.department ?? '',
      departmentId: query.departmentId ?? '',
      status: query.status ?? '',
    };
    return `${EMPLOYEES_LIST_CACHE_PREFIX}${JSON.stringify(normalized)}`;
  }

  private async invalidate(id: number): Promise<void> {
    await this.redisService.del(`${EMPLOYEE_CACHE_PREFIX}${id}`);
    this.logger.log(
      JSON.stringify({
        event: 'cache.invalidated',
        scope: 'employees.item',
        id,
      }),
    );
    await this.invalidateListCache();
  }

  private async invalidateListCache(): Promise<void> {
    // Any list may contain the changed employee, so we clear the whole employees list namespace.
    await this.redisService.delByPrefix(EMPLOYEES_LIST_CACHE_PREFIX);
    this.logger.log(
      JSON.stringify({ event: 'cache.invalidated', scope: 'employees.list' }),
    );
  }
}
