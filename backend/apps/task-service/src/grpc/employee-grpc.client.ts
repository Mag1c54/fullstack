import {
  BadGatewayException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Metadata,
  credentials,
  loadPackageDefinition,
  status as GrpcStatus,
  type ChannelCredentials,
  type Client,
  type ServiceError,
} from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getTraceId } from '@app/common/tracing/trace-context.js';

export interface EmployeeGrpcReply {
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

interface EmployeeServiceClient extends Client {
  getEmployee(
    request: { id: number },
    metadata: Metadata,
    options: { deadline: Date },
    callback: (error: ServiceError | null, response: EmployeeGrpcReply) => void,
  ): void;
  getEmployeesByIds(
    request: { ids: number[] },
    metadata: Metadata,
    options: { deadline: Date },
    callback: (
      error: ServiceError | null,
      response: { employees: EmployeeGrpcReply[] },
    ) => void,
  ): void;
}

function resolveProtoPath(): string {
  const explicit = process.env.EMPLOYEE_GRPC_PROTO_PATH;
  if (explicit && existsSync(explicit)) {
    return explicit;
  }

  const relative = 'libs/contracts/grpc/employee/employee.proto';
  const candidates: string[] = [resolve(process.cwd(), relative)];

  let current = dirname(fileURLToPath(import.meta.url));
  for (let depth = 0; depth < 12; depth += 1) {
    candidates.push(resolve(current, relative));
    const parent = dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }

  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    throw new Error(
      `Unable to locate employee.proto (set EMPLOYEE_GRPC_PROTO_PATH). Checked: ${candidates.join(', ')}`,
    );
  }
  return found;
}

@Injectable()
export class EmployeeGrpcClient implements OnModuleDestroy {
  private readonly logger = new Logger('EmployeeGrpcClient');
  private readonly client: EmployeeServiceClient;
  private readonly internalToken: string;
  private readonly deadlineMs: number;

  constructor(private readonly configService: ConfigService) {
    this.internalToken = configService.getOrThrow<string>('security.internalApiKey');
    this.deadlineMs = configService.get<number>('services.employeeGrpcDeadlineMs') ?? 2000;

    const packageDefinition = protoLoader.loadSync(resolveProtoPath(), {
      keepCase: false,
      longs: Number,
      enums: String,
      defaults: true,
      oneofs: true,
    });
    const loaded = loadPackageDefinition(packageDefinition) as unknown as {
      employee: { EmployeeService: new (
        address: string,
        channelCredentials: ChannelCredentials,
      ) => EmployeeServiceClient };
    };

    this.client = new loaded.employee.EmployeeService(
      configService.getOrThrow<string>('services.employeeGrpcUrl'),
      credentials.createInsecure(),
    );
  }

  onModuleDestroy(): void {
    this.client.close();
  }

  async getEmployee(id: number): Promise<EmployeeGrpcReply> {
    const response = await this.unary<EmployeeGrpcReply>((metadata, options, callback) => {
      this.client.getEmployee({ id }, metadata, options, callback);
    });
    if (!response || response.id <= 0) {
      throw new NotFoundException(`Employee with id ${id} was not found`);
    }
    return response;
  }

  async getEmployeesByIds(ids: number[]): Promise<Map<number, EmployeeGrpcReply>> {
    const uniqueIds = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))];
    if (uniqueIds.length === 0) {
      return new Map();
    }
    const response = await this.unary<{ employees: EmployeeGrpcReply[] }>(
      (metadata, options, callback) => {
        this.client.getEmployeesByIds({ ids: uniqueIds }, metadata, options, callback);
      },
    );
    return new Map((response?.employees ?? []).map((employee) => [employee.id, employee]));
  }

  private unary<T>(
    invoke: (
      metadata: Metadata,
      options: { deadline: Date },
      callback: (error: ServiceError | null, response: T) => void,
    ) => void,
  ): Promise<T> {
    return new Promise<T>((resolvePromise, rejectPromise) => {
      const metadata = new Metadata();
      metadata.set('x-internal-token', this.internalToken);
      const traceId = getTraceId();
      if (traceId) {
        metadata.set('x-trace-id', traceId);
        metadata.set('x-request-id', traceId);
      }
      const options = { deadline: new Date(Date.now() + this.deadlineMs) };

      invoke(metadata, options, (error, response) => {
        if (error) {
          rejectPromise(this.mapError(error));
          return;
        }
        resolvePromise(response);
      });
    });
  }

  private mapError(error: ServiceError): Error {
    const details = error.details || error.message || 'employee-service gRPC error';
    this.logger.warn(
      JSON.stringify({
        event: 'grpc.employee.call_failed',
        code: error.code,
        details,
      }),
    );

    switch (error.code) {
      case GrpcStatus.NOT_FOUND:
        return new NotFoundException(details);
      case GrpcStatus.DEADLINE_EXCEEDED:
        return new ServiceUnavailableException('Employee service did not respond in time');
      case GrpcStatus.UNAVAILABLE:
        return new ServiceUnavailableException('Employee service is unavailable');
      default:
        return new BadGatewayException('Employee service request failed');
    }
  }
}
