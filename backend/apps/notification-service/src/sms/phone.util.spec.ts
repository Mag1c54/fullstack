import { describe, expect, it } from 'vitest';
import { countSmsSegments, normalizePhone } from './phone.util.js';

describe('normalizePhone', () => {
  it('normalizes Russian numbers to E.164', () => {
    expect(normalizePhone('+7 (999) 123-45-67')).toBe('+79991234567');
    expect(normalizePhone('8 999 123-45-67')).toBe('+79991234567');
    expect(normalizePhone('9991234567')).toBe('+79991234567');
  });

  it('returns null for empty or invalid numbers', () => {
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone('   ')).toBeNull();
    expect(normalizePhone('not-a-phone')).toBeNull();
    expect(normalizePhone('123')).toBeNull();
  });
});

describe('countSmsSegments', () => {
  it('counts GSM-7 single and multipart messages', () => {
    expect(countSmsSegments('a'.repeat(160))).toBe(1);
    expect(countSmsSegments('a'.repeat(161))).toBe(2);
    expect(countSmsSegments('a'.repeat(306))).toBe(2);
    expect(countSmsSegments('a'.repeat(307))).toBe(3);
  });

  it('counts GSM extension characters as two septets', () => {
    // 80 euro signs = 160 septets -> still one segment.
    expect(countSmsSegments('€'.repeat(80))).toBe(1);
    expect(countSmsSegments('€'.repeat(81))).toBe(2);
    expect(countSmsSegments('{}[]')).toBe(1);
  });

  it('supports the full GSM basic alphabet', () => {
    expect(countSmsSegments('ÇØøΔΦΓΛΩΠΨΣΘΞÆæß¤¡')).toBe(1);
    expect(countSmsSegments('àùìòé')).toBe(1);
  });

  it('uses UCS-2 limits for Cyrillic and emoji', () => {
    expect(countSmsSegments('Привет')).toBe(1);
    expect(countSmsSegments('я'.repeat(70))).toBe(1);
    expect(countSmsSegments('я'.repeat(71))).toBe(2);
    expect(countSmsSegments('😀')).toBe(1);
    // 35 emoji = 70 UTF-16 code units -> one segment, 36 -> two.
    expect(countSmsSegments('😀'.repeat(35))).toBe(1);
    expect(countSmsSegments('😀'.repeat(36))).toBe(2);
  });
});
