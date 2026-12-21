import { describe, expect, it } from 'vitest';
import { safeStringify } from './safe-json.js';

describe('safeStringify', () => {
  it('serializes BigInt and circular references without throwing', () => {
    const value: Record<string, unknown> = {
      event: 'test',
      count: 42n,
    };
    value.self = value;

    const line = safeStringify(value);

    expect(JSON.parse(line)).toEqual({
      event: 'test',
      count: '42',
      self: '[Circular]',
    });
  });

  it('falls back to a valid JSON record when serialization fails', () => {
    const value = {
      toJSON() {
        throw new Error('boom');
      },
    };

    expect(() => safeStringify(value)).not.toThrow();
    expect(JSON.parse(safeStringify(value))).toEqual({
      message: '[Unserializable log record]',
    });
  });
});
