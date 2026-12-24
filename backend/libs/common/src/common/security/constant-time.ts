import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Compares two secrets without leaking their contents through timing.
 * Both values are hashed first so inputs of different lengths still take the
 * same constant-time comparison path and length differences are not exposed.
 */
export function timingSafeStringEqual(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  if (typeof left !== 'string' || typeof right !== 'string') {
    return false;
  }

  const leftDigest = createHash('sha256').update(left).digest();
  const rightDigest = createHash('sha256').update(right).digest();

  return timingSafeEqual(leftDigest, rightDigest);
}
