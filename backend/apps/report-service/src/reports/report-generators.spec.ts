import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  buildCsv,
  escapeCsvCell,
  formatCellValue,
  sanitizeSpreadsheetText,
} from './report-formatters.js';
import {
  generateCsvReport,
  generatePdfReport,
  generateXlsxReport,
} from './report-generators.js';

describe('report formatters', () => {
  it('neutralizes spreadsheet formula injection prefixes', () => {
    expect(sanitizeSpreadsheetText('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeSpreadsheetText('+1')).toBe("'+1");
    expect(sanitizeSpreadsheetText('-1')).toBe("'-1");
    expect(sanitizeSpreadsheetText('@cmd')).toBe("'@cmd");
    expect(sanitizeSpreadsheetText('  =1')).toBe("'  =1");
    expect(sanitizeSpreadsheetText('plain')).toBe('plain');
  });

  it('escapes CSV quotes, newlines and prefixes a UTF-8 BOM', () => {
    expect(escapeCsvCell('a,"b"\nc')).toBe('"a,""b""\nc"');
    expect(escapeCsvCell('=1+1')).toBe("'=1+1");
    expect(escapeCsvCell(42)).toBe('42');
    expect(escapeCsvCell(null)).toBe('');
    const csv = buildCsv(['A', 'B'], [['x', 'y']]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('A,B\r\nx,y\r\n');
  });

  it('formats nested values safely', () => {
    expect(formatCellValue(new Date('2026-01-02T03:04:05.000Z'))).toBe(
      '2026-01-02T03:04:05.000Z',
    );
    expect(formatCellValue({ a: 1 })).toBe('{"a":1}');
    expect(formatCellValue(undefined)).toBe('');
  });
});

describe('report generators', () => {
  const rows = [
    {
      id: 1,
      orderNumber: 'ORD-001',
      status: 'paid',
      total: 1200,
      shippingAddress: '=HYPERLINK("http://evil")',
      userName: 'Иван Петров',
      userEmail: 'ivan@example.com',
      createdAt: '2026-01-01T10:00:00.000Z',
    },
  ];

  it('generates a PDF document starting with the PDF magic header', async () => {
    const buffer = await generatePdfReport({
      type: 'orders',
      format: 'pdf',
      rows,
    });
    expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(buffer.length).toBeGreaterThan(1000);
  });

  it('generates an XLSX workbook with headers, frozen header row and filter', async () => {
    const buffer = await generateXlsxReport({
      type: 'orders',
      format: 'xlsx',
      rows,
    });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as never);
    const sheet = workbook.worksheets[0];
    expect(sheet).toBeDefined();
    expect(sheet.getRow(1).getCell(1).value).toBe('ID');
    expect(sheet.getRow(1).getCell(2).value).toBe('Order number');
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    expect(sheet.autoFilter).toBeDefined();
    expect(sheet.getRow(2).getCell(2).value).toBe('ORD-001');
    expect(sheet.getRow(2).getCell(5).value).toBe(
      '\'=HYPERLINK("http://evil")',
    );
  });

  it('generates CSV with formula escaping and Cyrillic content', () => {
    const buffer = generateCsvReport({ type: 'orders', format: 'csv', rows });
    const text = buffer.toString('utf8');
    expect(text.startsWith('\uFEFF')).toBe(true);
    expect(text).toContain("'=HYPERLINK");
    expect(text).toContain('Иван Петров');
  });
});
