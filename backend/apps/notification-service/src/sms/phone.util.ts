import { parsePhoneNumberFromString } from 'libphonenumber-js';

export function normalizePhone(
  raw: string,
  defaultCountry: 'RU' = 'RU',
): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const parsed = parsePhoneNumberFromString(trimmed, defaultCountry);
  if (!parsed || !parsed.isValid()) {
    return null;
  }
  return parsed.number;
}

// GSM 03.38 basic character set (each character is one septet).
const GSM_BASIC = new Set(
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ ÆæßÉ !"#¤%&\'()*+,-./' +
    '0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿' +
    'abcdefghijklmnopqrstuvwxyzäöñüà',
);

// GSM 03.38 extension table (each character is an escape + one septet).
const GSM_EXTENSION = new Set('^{}\\[~]|€');

function countGsmSeptets(text: string): number | null {
  let total = 0;
  for (const char of text) {
    if (GSM_BASIC.has(char)) {
      total += 1;
    } else if (GSM_EXTENSION.has(char)) {
      total += 2;
    } else {
      return null;
    }
  }
  return total;
}

export function countSmsSegments(text: string): number {
  const gsmSeptets = countGsmSeptets(text);
  if (gsmSeptets !== null) {
    if (gsmSeptets <= 160) {
      return 1;
    }
    return Math.ceil(gsmSeptets / 153);
  }
  // UCS-2 messages are limited by UTF-16 code units (surrogate pairs = 2).
  const units = text.length;
  if (units <= 70) {
    return 1;
  }
  return Math.ceil(units / 67);
}
