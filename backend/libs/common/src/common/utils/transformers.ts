import type { TransformFnParams } from 'class-transformer';

/** Converts common query-string boolean values while letting invalid values reach validation. */
export function toOptionalBoolean({ value }: TransformFnParams): unknown {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (value === true || value === 'true' || value === '1') {
    return true;
  }

  if (value === false || value === 'false' || value === '0') {
    return false;
  }

  return value;
}

/** Normalizes an email before uniqueness checks and persistence. */
export function normalizeEmail({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim().normalize('NFC').toLowerCase() : value;
}

/** Trims surrounding whitespace on text fields. */
export function trimString({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim() : value;
}
