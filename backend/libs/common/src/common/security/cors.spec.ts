import { describe, expect, it } from 'vitest';
import { buildCorsPolicy } from './cors.js';

describe('buildCorsPolicy', () => {
  it('disables credentials when any origin is allowed', () => {
    expect(buildCorsPolicy(['*'])).toEqual({
      origin: true,
      credentials: false,
    });
  });

  it('keeps an explicit allow-list and enables credentials for it', () => {
    const origins = ['http://localhost:5173', 'https://admin.example.com'];

    expect(buildCorsPolicy(origins)).toEqual({
      origin: origins,
      credentials: true,
    });
  });
});
