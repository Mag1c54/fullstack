import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import {
  buildPaginationMeta,
  calculateSkip,
} from '@app/common/common/utils/pagination.js';
import type { PaginationMeta } from '@app/common/common/utils/pagination.js';
import { EVENT_TOPICS } from '@app/contracts/index.js';
import { appendOutboxEvent } from '@app/common/outbox/outbox.helper.js';
import { DepartmentsService } from '../departments/departments.service.js';
import { RedisService } from '@app/common/redis/redis.service.js';
import {
  CACHE_TTL_SECONDS,
  EMPLOYEE_CACHE_PREFIX,
  EMPLOYEES_LIST_CACHE_PREFIX,
} from '@app/common/redis/redis.constants.js';
import { Employee } from './employee.entity.js';
import type { CreateEmployeeDto } from './dto/create-employee.dto.js';
import type { QueryEmployeesDto } from './dto/query-employees.dto.js';
import type { UpdateEmployeeDto } from './dto/update-employee.dto.js';

export interface EmployeeGrpcView {
  id: number;
  name: string;
  email: string;
  position: string;
  salary: number;
  status: string;
  imageKey: string;
  departmentId: number;
  departmentName: string;
  found: boolean;
}

function toGrpcView(employee: Employee): EmployeeGrpcView {
  const department = employee.department ?? null;
  return {
    id: employee.id,
    name: employee.name,
    email: employee.email,
    position: employee.position ?? '',
    salary: employee.salary === null || employee.salary === undefined ? 0 : Number(employee.salary),
    status: employee.status,
    imageKey: employee.imageKey ?? '',
    departmentId: department?.id ?? employee.departmentId ?? 0,
    departmentName: department?.name ?? '',
    found: true,
  };
}

@Injectable()
export class EmployeesService {
  private readonly logger = new Logger('Employees');

  constructor(
    @InjectRepository(Employee)
    private readonly employeesRepository: Repository<Employee>,
    private readonly departmentsService: DepartmentsService,
    private readonly redisService: RedisService,
    private readonly dataSource: DataSource,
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

    let savedId = 0;
    await this.dataSource.transaction(async (manager) => {
      const employee = manager.create(Employee, {
        name: dto.name,
        email: dto.email.toLowerCase(),
        position: dto.position ?? null,
        salary: dto.salary ?? null,
        status: dto.status,
        department,
        imageKey: null,
      });
      const saved = await manager.save(Employee, employee);
      savedId = saved.id;

      await appendOutboxEvent(manager, {
        eventType: EVENT_TOPICS.EMPLOYEE_CREATED,
        aggregateType: 'employee',
        aggregateId: saved.id,
        payload: {
          employeeId: saved.id,
          name: saved.name,
          email: saved.email,
          position: saved.position,
          salary: saved.salary,
          status: saved.status,
          departmentId: department?.id ?? null,
        },
      });
    });

    await this.invalidateListCache();
    this.logger.log(
      JSON.stringify({ event: 'employee.created', employeeId: savedId }),
    );
    return this.findOne(savedId);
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

    let saved!: Employee;
    await this.dataSource.transaction(async (manager) => {
      saved = await manager.save(Employee, employee);
      await appendOutboxEvent(manager, {
        eventType: EVENT_TOPICS.EMPLOYEE_UPDATED,
        aggregateType: 'employee',
        aggregateId: saved.id,
        payload: {
          employeeId: saved.id,
          name: saved.name,
          email: saved.email,
          position: saved.position,
          salary: saved.salary,
          status: saved.status,
          departmentId: saved.department?.id ?? saved.departmentId ?? null,
        },
      });
    });

    await this.invalidate(id);
    this.logger.log(
      JSON.stringify({ event: 'employee.updated', employeeId: saved.id }),
    );
    return this.findOne(saved.id);
  }

  async remove(id: number): Promise<{ deleted: true; id: number }> {
    const employee = await this.findEntityOrFail(id);
    const deletedPayload = {
      employeeId: employee.id,
      name: employee.name,
      email: employee.email,
    };
    await this.dataSource.transaction(async (manager) => {
      await manager.remove(Employee, employee);
      await appendOutboxEvent(manager, {
        eventType: EVENT_TOPICS.EMPLOYEE_DELETED,
        aggregateType: 'employee',
        aggregateId: id,
        payload: deletedPayload,
      });
    });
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

  async getGrpcEmployee(id: number): Promise<EmployeeGrpcView> {
    const employee = await this.employeesRepository.findOne({
      where: { id },
      relations: { department: true },
    });
    if (!employee) {
      throw new NotFoundException(`Employee with id ${id} was not found`);
    }
    return toGrpcView(employee);
  }

  async getGrpcEmployees(ids: number[]): Promise<EmployeeGrpcView[]> {
    const uniqueIds = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))];
    if (uniqueIds.length === 0) {
      return [];
    }
    const employees = await this.employeesRepository.find({
      where: { id: In(uniqueIds) },
      relations: { department: true },
    });
    return employees.map(toGrpcView);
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
