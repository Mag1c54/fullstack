import { describe, expect, it } from 'vitest';
import { createLogRecord } from './log-record.js';

const now = new Date('2026-01-01T10:00:00.000Z');

describe('createLogRecord', () => {
  it('promotes JSON log payload fields to the top level', () => {
    const record = createLogRecord({
      level: 'info',
      message: JSON.stringify({ event: 'employee.created', employeeId: 123 }),
      optionalParams: ['Employees'],
      service: 'Test API',
      now,
    });

    expect(record).toMatchObject({
      '@timestamp': '2026-01-01T10:00:00.000Z',
      timestamp: '2026-01-01T10:00:00.000Z',
      level: 'info',
      service: 'Test API',
      context: 'Employees',
      event: 'employee.created',
      employeeId: 123,
    });
  });

  it('keeps plain string messages and merges object params', () => {
    const record = createLogRecord({
      level: 'warn',
      message: 'Redis connection closed',
      optionalParams: [{ connection: 'cache' }, 'Redis'],
      service: 'Test API',
      now,
    });

    expect(record).toMatchObject({
      level: 'warn',
      context: 'Redis',
      message: 'Redis connection closed',
      connection: 'cache',
    });
  });

  it('serializes errors and stack traces', () => {
    const error = new Error('boom');
    const record = createLogRecord({
      level: 'error',
      message: 'Request failed',
      optionalParams: [error, 'ExceptionFilter'],
      service: 'Test API',
      now,
    });

    expect(record).toMatchObject({
      level: 'error',
      context: 'ExceptionFilter',
      message: 'Request failed',
      stack: error.stack,
      error: {
        name: 'Error',
        message: 'boom',
        stack: error.stack,
      },
    });
  });

  it('captures a separate stack trace and logger context', () => {
    const stack = 'Error: boom\n    at handler (/app/src/test.ts:10:5)';
    const record = createLogRecord({
      level: 'error',
      message: JSON.stringify({ event: 'http.error', statusCode: 500 }),
      optionalParams: [stack, 'ExceptionFilter'],
      service: 'Test API',
      now,
    });

    expect(record).toMatchObject({
      event: 'http.error',
      statusCode: 500,
      level: 'error',
      context: 'ExceptionFilter',
      stack,
    });
  });
});
