import { Controller, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GrpcMethod, RpcException } from '@nestjs/microservices';
import { status as GrpcStatus, type Metadata } from '@grpc/grpc-js';
import { timingSafeStringEqual } from '@app/common/common/security/constant-time.js';
import { getTraceId, runWithTrace } from '@app/common/tracing/trace-context.js';
import {
  EmployeesService,
  type EmployeeGrpcView,
} from './employees.service.js';

interface GetEmployeeRequest {
  id: number;
}

interface GetEmployeesByIdsRequest {
  ids: number[];
}

@Controller()
export class EmployeeGrpcController {
  private readonly logger = new Logger('EmployeeGrpc');

  constructor(
    private readonly employeesService: EmployeesService,
    private readonly configService: ConfigService,
  ) {}

  @GrpcMethod('EmployeeService', 'GetEmployee')
  async getEmployee(
    request: GetEmployeeRequest,
    metadata: Metadata,
  ): Promise<EmployeeGrpcView> {
    this.assertInternalToken(metadata);
    const traceId = this.metadataValue(metadata, 'x-trace-id') ?? getTraceId();
    return runWithTrace(
      { traceId: traceId ?? `grpc-${Date.now()}`, requestId: traceId },
      async () => {
        try {
          const employee = await this.employeesService.getGrpcEmployee(
            Number(request.id),
          );
          this.logger.log(
            JSON.stringify({
              event: 'grpc.employee.get',
              employeeId: employee.id,
              traceId: traceId ?? undefined,
            }),
          );
          return employee;
        } catch (error) {
          if (error instanceof NotFoundException) {
            throw new RpcException({
              code: GrpcStatus.NOT_FOUND,
              message: error.message,
            });
          }
          this.logger.error(
            JSON.stringify({
              event: 'grpc.employee.get_failed',
              error: error instanceof Error ? error.message : String(error),
            }),
          );
          throw new RpcException({
            code: GrpcStatus.INTERNAL,
            message: 'Failed to load employee',
          });
        }
      },
    );
  }

  @GrpcMethod('EmployeeService', 'GetEmployeesByIds')
  async getEmployeesByIds(
    request: GetEmployeesByIdsRequest,
    metadata: Metadata,
  ): Promise<{ employees: EmployeeGrpcView[] }> {
    this.assertInternalToken(metadata);
    const traceId = this.metadataValue(metadata, 'x-trace-id') ?? getTraceId();
    return runWithTrace(
      { traceId: traceId ?? `grpc-${Date.now()}`, requestId: traceId },
      async () => {
        const employees = await this.employeesService.getGrpcEmployees(
          Array.isArray(request.ids) ? request.ids.map(Number) : [],
        );
        return { employees };
      },
    );
  }

  private assertInternalToken(metadata: Metadata): void {
    const token = this.metadataValue(metadata, 'x-internal-token');
    const expected = this.configService.getOrThrow<string>(
      'security.internalApiKey',
    );
    if (!timingSafeStringEqual(token, expected)) {
      throw new RpcException({
        code: GrpcStatus.UNAUTHENTICATED,
        message: 'Invalid service credentials',
      });
    }
  }

  private metadataValue(metadata: Metadata, key: string): string | undefined {
    const values = metadata?.get(key);
    if (!values || values.length === 0) {
      return undefined;
    }
    const first = values[0];
    return typeof first === 'string' ? first : first.toString();
  }
}
