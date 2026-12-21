import { afterEach, describe, expect, it, vi } from 'vitest';
import { StructuredLogger } from './structured-logger.service.js';

describe('StructuredLogger', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('writes one JSON line and ships the record to the log sink', () => {
    const sink = { send: vi.fn() };
    const configService = {
      get: vi.fn((key: string) =>
        key === 'app.name' ? 'Test API' : undefined,
      ),
    };
    const logger = new StructuredLogger(configService as never, sink as never);
    const stdout = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);

    logger.log(
      JSON.stringify({ event: 'employee.created', employeeId: 123 }),
      'Employees',
    );

    expect(stdout).toHaveBeenCalledTimes(1);
    const line = String(stdout.mock.calls[0]?.[0]);
    expect(line.endsWith('\n')).toBe(true);

    const record = JSON.parse(line) as Record<string, unknown>;
    expect(record).toMatchObject({
      level: 'info',
      service: 'Test API',
      context: 'Employees',
      event: 'employee.created',
      employeeId: 123,
    });
    expect(record.timestamp).toEqual(expect.any(String));
    expect(record['@timestamp']).toBe(record.timestamp);
    expect(sink.send).toHaveBeenCalledWith(record);
  });

  it('does not throw when a logged object contains a circular reference', () => {
    const sink = { send: vi.fn() };
    const configService = { get: vi.fn(() => undefined) };
    const logger = new StructuredLogger(configService as never, sink as never);
    const stdout = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);
    const payload: Record<string, unknown> = { event: 'test.circular' };
    payload.self = payload;

    expect(() => logger.log(payload, 'Test')).not.toThrow();

    const parsed = JSON.parse(String(stdout.mock.calls[0]?.[0])) as Record<
      string,
      unknown
    >;
    expect(parsed).toMatchObject({
      event: 'test.circular',
      level: 'info',
    });
    expect(parsed.self).toMatchObject({
      event: 'test.circular',
      self: '[Circular]',
    });
    expect(sink.send).toHaveBeenCalledTimes(1);
  });

  it('writes warning and error records to stderr', () => {
    const sink = { send: vi.fn() };
    const configService = { get: vi.fn(() => undefined) };
    const logger = new StructuredLogger(configService as never, sink as never);
    const stderr = vi
      .spyOn(process.stderr, 'write')
      .mockImplementation(() => true);

    logger.warn(JSON.stringify({ event: 'rate_limit.exceeded' }), 'Auth');
    logger.error(
      JSON.stringify({ event: 'http.error', statusCode: 500 }),
      'HTTP',
    );

    expect(stderr).toHaveBeenCalledTimes(2);
    expect(sink.send).toHaveBeenCalledTimes(2);
  });
});
