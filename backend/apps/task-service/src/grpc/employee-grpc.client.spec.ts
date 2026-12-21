import {
  BadGatewayException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { status as GrpcStatus, type Metadata } from '@grpc/grpc-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runWithTrace } from '@app/common/tracing/trace-context.js';
import {
  EmployeeGrpcClient,
  type EmployeeGrpcReply,
} from './employee-grpc.client.js';

type UnaryCallback = (error: unknown, response?: unknown) => void;

interface FakeGrpcClient {
  getEmployee: ReturnType<typeof vi.fn>;
  getEmployeesByIds: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}

const employee: EmployeeGrpcReply = {
  id: 5,
  name: 'Jane Doe',
  email: 'jane@example.com',
  position: 'Engineer',
  salary: 100000,
  status: 'active',
  imageKey: '',
  departmentId: 2,
  departmentName: 'Engineering',
  found: true,
};

function grpcError(code: number, details: string) {
  return Object.assign(new Error(details), { code, details });
}

describe('EmployeeGrpcClient', () => {
  let fakeClient: FakeGrpcClient;
  let client: EmployeeGrpcClient;

  beforeEach(() => {
    const configValues: Record<string, unknown> = {
      'security.internalApiKey': 'internal-test-token-123456',
      'services.employeeGrpcDeadlineMs': 2000,
      'services.employeeGrpcUrl': '127.0.0.1:50059',
    };
    const configService = {
      get: vi.fn((key: string) => configValues[key]),
      getOrThrow: vi.fn((key: string) => configValues[key]),
    };

    client = new EmployeeGrpcClient(configService as unknown as ConfigService);
    fakeClient = {
      getEmployee: vi.fn(),
      getEmployeesByIds: vi.fn(),
      close: vi.fn(),
    };
    (client as unknown as { client: FakeGrpcClient }).client = fakeClient;
  });

  it('sends internal token and trace metadata with a 2000ms deadline', async () => {
    const startedAt = Date.now();
    fakeClient.getEmployee.mockImplementation(
      (
        request: { id: number },
        metadata: Metadata,
        options: { deadline: Date },
        callback: UnaryCallback,
      ) => {
        expect(request).toEqual({ id: 5 });
        expect(metadata.get('x-internal-token')[0].toString()).toBe(
          'internal-test-token-123456',
        );
        expect(metadata.get('x-trace-id')[0].toString()).toBe('trace-xyz');
        expect(options.deadline.getTime()).toBeGreaterThanOrEqual(
          startedAt + 1900,
        );
        expect(options.deadline.getTime()).toBeLessThanOrEqual(Date.now() + 2100);
        callback(null, employee);
      },
    );

    const result = await runWithTrace({ traceId: 'trace-xyz' }, () =>
      client.getEmployee(5),
    );
    expect(result).toEqual(employee);
  });

  it.each([
    [
      GrpcStatus.NOT_FOUND,
      'Employee with id 5 was not found',
      NotFoundException,
      404,
    ],
    [
      GrpcStatus.DEADLINE_EXCEEDED,
      'Employee service did not respond in time',
      ServiceUnavailableException,
      503,
    ],
    [
      GrpcStatus.UNAVAILABLE,
      'Employee service is unavailable',
      ServiceUnavailableException,
      503,
    ],
    [
      GrpcStatus.INTERNAL,
      'Employee service request failed',
      BadGatewayException,
      502,
    ],
  ])(
    'maps gRPC status %s to HTTP %s',
    async (code, expectedMessage, exceptionType, expectedStatus) => {
      fakeClient.getEmployee.mockImplementation(
        (_request: unknown, _metadata: Metadata, _options: unknown, callback: UnaryCallback) => {
          callback(
            grpcError(
              code,
              expectedStatus === 404 ? expectedMessage : 'grpc failure',
            ),
          );
        },
      );

      const error = await client.getEmployee(5).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(exceptionType);
      expect((error as { getStatus: () => number }).getStatus()).toBe(
        expectedStatus,
      );
      expect((error as Error).message).toBe(expectedMessage);
    },
  );

  it('returns an empty map for empty ids and batches existing employees', async () => {
    const resultEmpty = await client.getEmployeesByIds([]);
    expect(resultEmpty.size).toBe(0);
    expect(fakeClient.getEmployeesByIds).not.toHaveBeenCalled();

    fakeClient.getEmployeesByIds.mockImplementation(
      (
        request: { ids: number[] },
        _metadata: Metadata,
        _options: unknown,
        callback: UnaryCallback,
      ) => {
        expect(request).toEqual({ ids: [5] });
        callback(null, { employees: [{ ...employee, id: 5, found: true }] });
      },
    );

    const result = await client.getEmployeesByIds([5, 5, 0, -1]);
    expect(result.get(5)).toMatchObject({ id: 5, name: 'Jane Doe' });
  });
});
