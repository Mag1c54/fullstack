import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { buildPaginationMeta, calculateSkip } from '@app/common/common/utils/pagination.js';
import type { PaginationMeta } from '@app/common/common/utils/pagination.js';
import { EVENT_TOPICS } from '@app/contracts/index.js';
import { appendOutboxEvent } from '@app/common/outbox/outbox.helper.js';
import { EmployeeGrpcClient, type EmployeeGrpcReply } from '../grpc/employee-grpc.client.js';
import { Task, type AssignedEmployeeView } from './task.entity.js';
import type { CreateTaskDto } from './dto/create-task.dto.js';
import type { QueryTasksDto } from './dto/query-tasks.dto.js';
import type { UpdateTaskDto } from './dto/update-task.dto.js';

function toEmployeeView(employee: EmployeeGrpcReply): AssignedEmployeeView {
  return {
    id: employee.id,
    name: employee.name,
    email: employee.email,
    position: employee.position,
    status: employee.status,
    departmentId: employee.departmentId,
    departmentName: employee.departmentName,
  };
}

@Injectable()
export class TasksService {
  private readonly logger = new Logger('Tasks');

  constructor(
    @InjectRepository(Task)
    private readonly tasksRepository: Repository<Task>,
    private readonly employeeGrpcClient: EmployeeGrpcClient,
    private readonly dataSource: DataSource,
  ) {}

  async create(dto: CreateTaskDto): Promise<Task> {
    const assignedEmployeeId = dto.assignedEmployeeId ?? null;
    if (assignedEmployeeId !== null) {
      await this.assertEmployeeExists(assignedEmployeeId);
    }

    let savedId = 0;
    await this.dataSource.transaction(async (manager) => {
      const task = manager.create(Task, {
        title: dto.title,
        description: dto.description ?? null,
        status: dto.status,
        assignedEmployeeId,
      });
      const saved = await manager.save(Task, task);
      savedId = saved.id;

      await appendOutboxEvent(manager, {
        eventType: EVENT_TOPICS.TASK_CREATED,
        aggregateType: 'task',
        aggregateId: saved.id,
        payload: {
          taskId: saved.id,
          title: saved.title,
          description: saved.description,
          status: saved.status,
          assignedEmployeeId: saved.assignedEmployeeId,
        },
      });
    });

    this.logger.log(JSON.stringify({ event: 'task.created', taskId: savedId }));
    return this.findOne(savedId);
  }

  async findAll(query: QueryTasksDto): Promise<{ items: Task[]; meta: PaginationMeta }> {
    const builder = this.tasksRepository.createQueryBuilder('task');

    if (query.search) {
      builder.andWhere('(task.title ILIKE :search OR task.description ILIKE :search)', {
        search: `%${query.search}%`,
      });
    }

    if (query.status) {
      builder.andWhere('task.status = :status', { status: query.status });
    }

    if (query.assignedEmployeeId !== undefined) {
      builder.andWhere('task.assignedEmployeeId = :employeeId', {
        employeeId: query.assignedEmployeeId,
      });
    }

    builder
      .orderBy(`task.${query.sortBy}`, query.order.toUpperCase() as 'ASC' | 'DESC')
      .skip(calculateSkip(query.page, query.limit))
      .take(query.limit);

    const [items, total] = await builder.getManyAndCount();
    await this.enrichWithEmployees(items);

    return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
  }

  async findOne(id: number): Promise<Task> {
    const task = await this.tasksRepository.findOne({ where: { id } });
    if (!task) {
      throw new NotFoundException(`Task with id ${id} was not found`);
    }
    await this.enrichWithEmployees([task]);
    return task;
  }

  async update(id: number, dto: UpdateTaskDto): Promise<Task> {
    const task = await this.findEntityOrFail(id);

    if (dto.title !== undefined) task.title = dto.title;
    if (dto.description !== undefined) task.description = dto.description ?? null;
    if (dto.status !== undefined) task.status = dto.status;

    const requestedEmployeeId = dto.assignedEmployeeId as number | null | undefined;
    if (requestedEmployeeId !== undefined) {
      if (requestedEmployeeId === null) {
        task.assignedEmployeeId = null;
      } else {
        await this.assertEmployeeExists(Number(requestedEmployeeId));
        task.assignedEmployeeId = Number(requestedEmployeeId);
      }
    }

    await this.dataSource.transaction(async (manager) => {
      const saved = await manager.save(Task, task);
      await appendOutboxEvent(manager, {
        eventType: EVENT_TOPICS.TASK_UPDATED,
        aggregateType: 'task',
        aggregateId: saved.id,
        payload: {
          taskId: saved.id,
          title: saved.title,
          description: saved.description,
          status: saved.status,
          assignedEmployeeId: saved.assignedEmployeeId,
        },
      });
    });

    this.logger.log(JSON.stringify({ event: 'task.updated', taskId: id }));
    return this.findOne(id);
  }

  async remove(id: number): Promise<{ deleted: true; id: number }> {
    const task = await this.findEntityOrFail(id);
    const deletedPayload = {
      taskId: task.id,
      title: task.title,
      description: task.description,
      status: task.status,
      assignedEmployeeId: task.assignedEmployeeId,
    };

    await this.dataSource.transaction(async (manager) => {
      await manager.remove(Task, task);
      await appendOutboxEvent(manager, {
        eventType: EVENT_TOPICS.TASK_DELETED,
        aggregateType: 'task',
        aggregateId: id,
        payload: deletedPayload,
      });
    });

    this.logger.log(JSON.stringify({ event: 'task.deleted', taskId: id }));
    return { deleted: true, id };
  }

  private async findEntityOrFail(id: number): Promise<Task> {
    const task = await this.tasksRepository.findOne({ where: { id } });
    if (!task) {
      throw new NotFoundException(`Task with id ${id} was not found`);
    }
    return task;
  }

  private async assertEmployeeExists(id: number): Promise<void> {
    if (!Number.isInteger(id) || id <= 0) {
      throw new BadRequestException('assignedEmployeeId must be a positive integer');
    }
    await this.employeeGrpcClient.getEmployee(id);
  }

  private async enrichWithEmployees(tasks: Task[]): Promise<void> {
    const ids = tasks
      .map((task) => task.assignedEmployeeId)
      .filter((id): id is number => typeof id === 'number' && id > 0);

    if (ids.length === 0) {
      for (const task of tasks) {
        task.assignedEmployee = null;
      }
      return;
    }

    try {
      const employees = await this.employeeGrpcClient.getEmployeesByIds(ids);
      for (const task of tasks) {
        const employee = task.assignedEmployeeId
          ? employees.get(task.assignedEmployeeId)
          : undefined;
        task.assignedEmployee = employee ? toEmployeeView(employee) : null;
      }
    } catch (error) {
      // Read endpoints stay available even if employee-service is temporarily down;
      // write endpoints still validate assignees and propagate gRPC errors.
      this.logger.warn(
        JSON.stringify({
          event: 'task.enrichment_failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      for (const task of tasks) {
        task.assignedEmployee = null;
      }
    }
  }
}
