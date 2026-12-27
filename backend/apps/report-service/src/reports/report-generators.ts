import ExcelJS from 'exceljs';
import { createRequire } from 'node:module';
import { dirname, resolve, sep } from 'node:path';
import pdfmake from 'pdfmake';
import Roboto from 'pdfmake/fonts/Roboto.js';
import {
  REPORT_TYPE_DEFINITIONS,
  type ReportFormat,
  type ReportType,
  type ReportTypeDefinition,
} from './report.constants.js';
import {
  buildCsv,
  formatCellValue,
  toSpreadsheetCell,
} from './report-formatters.js';

interface PdfMakeInstance {
  addFonts: (fonts: unknown) => void;
  createPdf: (definition: unknown) => { getBuffer: () => Promise<Buffer> };
  setUrlAccessPolicy?: (callback: (url: string) => boolean) => void;
  setLocalAccessPolicy?: (
    callback: (path: string, file?: unknown) => boolean,
  ) => void;
}

let pdfConfigured = false;
let pdfFontsDir = '';

function resolvePdfFontsDir(): string {
  if (pdfFontsDir) {
    return pdfFontsDir;
  }
  const require = createRequire(import.meta.url);
  const pdfmakeRoot = dirname(require.resolve('pdfmake/package.json'));
  const fontsDir = resolve(pdfmakeRoot, 'fonts');
  pdfFontsDir =
    process.platform === 'win32' ? fontsDir.toLowerCase() : fontsDir;
  return pdfFontsDir;
}

function getPdfMake(): PdfMakeInstance {
  const instance = pdfmake as unknown as PdfMakeInstance;
  if (!pdfConfigured) {
    const fontsDir = resolvePdfFontsDir();
    instance.addFonts(Roboto);
    instance.setUrlAccessPolicy?.(() => false);
    // pdfmake loads the bundled Roboto font files from disk; allow only files
    // inside its own fonts directory and deny every other local path.
    instance.setLocalAccessPolicy?.((path) => {
      const resolved = resolve(path);
      const normalized =
        process.platform === 'win32' ? resolved.toLowerCase() : resolved;
      return normalized.startsWith(`${fontsDir}${sep}`);
    });
    pdfConfigured = true;
  }
  return instance;
}

export interface GenerateReportInput {
  type: ReportType;
  format: ReportFormat;
  rows: Record<string, unknown>[];
  title?: string;
  generatedAt?: Date;
}

function resolveDefinition(type: ReportType): ReportTypeDefinition {
  return REPORT_TYPE_DEFINITIONS[type];
}

export async function generatePdfReport(
  input: GenerateReportInput,
): Promise<Buffer> {
  const definition = resolveDefinition(input.type);
  const generatedAt = input.generatedAt ?? new Date();
  const pdf = getPdfMake();
  const headers = definition.columns.map((column) => ({
    text: column.header,
    style: 'tableHeader',
  }));
  const body: unknown[][] = [
    headers,
    ...input.rows.map((row) =>
      definition.columns.map((column) => ({
        text: formatCellValue(row[column.key]),
      })),
    ),
  ];
  const wide = definition.columns.length > 6;
  const docDefinition = {
    pageSize: 'A4',
    pageOrientation: wide ? 'landscape' : 'portrait',
    margin: [24, 24, 24, 24],
    defaultStyle: { font: 'Roboto', fontSize: wide ? 7 : 8 },
    info: {
      title: input.title ?? definition.title,
      creator: 'Fullstack Reports',
      creationDate: generatedAt,
    },
    content: [
      { text: input.title ?? definition.title, style: 'title' },
      {
        text: `Generated at ${generatedAt.toISOString()} • ${input.rows.length} row(s)`,
        style: 'subtitle',
      },
      {
        table: {
          headerRows: 1,
          widths: definition.columns.map((column) => column.width),
          body,
        },
        layout: 'lightHorizontalLines',
      },
    ],
    styles: {
      title: { fontSize: 16, bold: true, margin: [0, 0, 0, 4] },
      subtitle: { fontSize: 8, color: '#666666', margin: [0, 0, 0, 12] },
      tableHeader: { bold: true, fontSize: wide ? 7 : 8, color: '#1f2937' },
    },
  };

  const document = pdf.createPdf(docDefinition);
  return document.getBuffer();
}

export async function generateXlsxReport(
  input: GenerateReportInput,
): Promise<Buffer> {
  const definition = resolveDefinition(input.type);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Fullstack Reports';
  workbook.created = input.generatedAt ?? new Date();
  const worksheet = workbook.addWorksheet(input.type.slice(0, 31), {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  worksheet.columns = definition.columns.map((column) => ({
    header: column.header,
    key: column.key,
    width: column.width,
  }));

  const headerRow = worksheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1F2937' },
  };
  headerRow.alignment = { vertical: 'middle' };
  headerRow.height = 20;

  for (const row of input.rows) {
    worksheet.addRow(
      definition.columns.map((column) => toSpreadsheetCell(row[column.key])),
    );
  }

  const lastColumnLetter = worksheet.getColumn(
    definition.columns.length,
  ).letter;
  worksheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: definition.columns.length },
  };
  worksheet.getRow(1).getCell(1).alignment = { vertical: 'middle' };
  if (lastColumnLetter) {
    worksheet.getColumn(definition.columns.length).width =
      definition.columns[definition.columns.length - 1]?.width ?? 12;
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export function generateCsvReport(input: GenerateReportInput): Buffer {
  const definition = resolveDefinition(input.type);
  const headers = definition.columns.map((column) => column.header);
  const rows = input.rows.map((row) =>
    definition.columns.map((column) => row[column.key]),
  );
  return Buffer.from(buildCsv(headers, rows), 'utf8');
}

export async function generateReportBuffer(
  input: GenerateReportInput,
): Promise<Buffer> {
  switch (input.format) {
    case 'pdf':
      return generatePdfReport(input);
    case 'xlsx':
      return generateXlsxReport(input);
    case 'csv':
      return Promise.resolve(generateCsvReport(input));
  }
}
