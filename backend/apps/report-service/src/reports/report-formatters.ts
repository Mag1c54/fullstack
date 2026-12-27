export function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return '';
    }
  }
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return String(value);
  }
  return '';
}

/**
 * Neutralizes spreadsheet formula injection (OWASP CSV injection):
 * any text cell starting with =, +, -, @ (optionally after whitespace or
 * control characters) is prefixed with a single quote.
 */
export function sanitizeSpreadsheetText(value: string): string {
  if (value.length === 0) {
    return value;
  }
  if (/^[\s]*[=+\-@]/.test(value) || /^[\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function escapeCsvCell(value: unknown): string {
  const raw =
    typeof value === 'string'
      ? sanitizeSpreadsheetText(value)
      : formatCellValue(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function buildCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map((header) => escapeCsvCell(header)).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsvCell(cell)).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function toSpreadsheetCell(
  value: unknown,
): string | number | boolean | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  return sanitizeSpreadsheetText(formatCellValue(value));
}
