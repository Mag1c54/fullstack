import { describe, expect, it } from 'vitest';
import { timingSafeStringEqual } from './constant-time.js';

describe('timingSafeStringEqual', () => {
  it('returns true for identical strings', () => {
    expect(timingSafeStringEqual('internal-secret', 'internal-secret')).toBe(
      true,
    );
  });

  it('returns false for different strings of equal or different length', () => {
    expect(timingSafeStringEqual('internal-secret', 'internal-secreX')).toBe(
      false,
    );
    expect(timingSafeStringEqual('short', 'much-longer-secret')).toBe(false);
  });

  it('returns false when either value is missing', () => {
    expect(timingSafeStringEqual(undefined, 'secret')).toBe(false);
    expect(timingSafeStringEqual('secret', null)).toBe(false);
    expect(timingSafeStringEqual(undefined, undefined)).toBe(false);
  });
});
