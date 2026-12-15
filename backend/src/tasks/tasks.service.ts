import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { buildPaginationMeta, calculateSkip } from '../common/utils/pagination.js';
import type { PaginationMeta } from '../common/utils/pagination.js';
import { EmployeesService } from '../employees/employees.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RedisService } from '../redis/redis.service.js';
import { TASK_EVENTS_CHANNEL } from '../redis/redis.constants.js';
import { Task } from './task.entity.js';
import type { CreateTaskDto } from './dto/create-task.dto.js';
import type { QueryTasksDto } from './dto/query-tasks.dto.js';
import type { UpdateTaskDto } from './dto/update-task.dto.js';

@Injectable()
export class TasksService {
  private readonly logger = new Logger('Tasks');

  constructor(
    @InjectRepository(Task)
    private readonly tasksRepository: Repository<Task>,
    private readonly employeesService: EmployeesService,
    private readonly notificationsService: NotificationsService,
    private readonly redisService: RedisService,
  ) {}

  async create(dto: CreateTaskDto): Promise<Task> {
    const assignee = dto.assignedEmployeeId
      ? await this.employeesService.findEntityOrFail(dto.assignedEmployeeId)
      : null;

    const task = this.tasksRepository.create({
      title: dto.title,
      description: dto.description ?? null,
      status: dto.status,
      assignedEmployee: assignee,
    });

    const saved = await this.tasksRepository.save(task);

    await this.notificationsService.enqueue({
      type: 'task.created',
      taskId: saved.id,
      employeeId: saved.assignedEmployeeId ?? null,
      title: saved.title,
    });

    // Pub/Sub event for other services/listeners.
    await this.redisService.publish(TASK_EVENTS_CHANNEL, {
      event: 'task.created',
      taskId: saved.id,
      assignedEmployeeId: saved.assignedEmployeeId ?? null,
      title: saved.title,
      createdAt: new Date().toISOString(),
    });
    this.logger.log(JSON.stringify({ event: 'task.created', taskId: saved.id }));

    return this.findOne(saved.id);
  }

  async findAll(query: QueryTasksDto): Promise<{ items: Task[]; meta: PaginationMeta }> {
    const builder = this.tasksRepository
      .createQueryBuilder('task')
      .leftJoinAndSelect('task.assignedEmployee', 'employee');

    if (query.search) {
      builder.andWhere('(task.title ILIKE :search OR task.description ILIKE :search)', {
        search: `%${query.search}%`,
      });
    }

    if (query.status) {
      builder.andWhere('task.status = :status', { status: query.status });
    }

    if (query.assignedEmployeeId !== undefined) {
      builder.andWhere('employee.id = :employeeId', { employeeId: query.assignedEmployeeId });
    }

    builder
      .orderBy(`task.${query.sortBy}`, query.order.toUpperCase() as 'ASC' | 'DESC')
      .skip(calculateSkip(query.page, query.limit))
      .take(query.limit);

    const [items, total] = await builder.getManyAndCount();
    return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
  }

  async findOne(id: number): Promise<Task> {
    const task = await this.tasksRepository.findOne({
      where: { id },
      relations: { assignedEmployee: true },
    });
    if (!task) {
      throw new NotFoundException(`Task with id ${id} was not found`);
    }
    return task;
  }

  async update(id: number, dto: UpdateTaskDto): Promise<Task> {
    const task = await this.findOne(id);

    if (dto.title !== undefined) task.title = dto.title;
    if (dto.description !== undefined) task.description = dto.description ?? null;
    if (dto.status !== undefined) task.status = dto.status;
    if (dto.assignedEmployeeId !== undefined) {
      task.assignedEmployee = await this.employeesService.findEntityOrFail(dto.assignedEmployeeId);
    }

    await this.tasksRepository.save(task);
    return this.findOne(id);
  }

  async remove(id: number): Promise<{ deleted: true; id: number }> {
    const task = await this.findOne(id);
    await this.tasksRepository.remove(task);
    return { deleted: true, id };
  }
}
