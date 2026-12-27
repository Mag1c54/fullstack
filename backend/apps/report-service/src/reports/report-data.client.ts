import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  REPORT_FETCH_PAGE_SIZE,
  REPORT_MAX_FETCH_PAGES,
  type ReportType,
} from './report.constants.js';

const ALLOWED_QUERY_KEYS = [
  'dateFrom',
  'dateTo',
  'status',
  'category',
  'action',
  'role',
  'userId',
  'departmentId',
  'assignedEmployeeId',
] as const;

const ENDPOINTS: Record<
  ReportType,
  { service: 'auth' | 'employee' | 'task'; path: string }
> = {
  orders: { service: 'auth', path: 'orders' },
  products: { service: 'auth', path: 'products' },
  payments: { service: 'auth', path: 'payments' },
  audit: { service: 'auth', path: 'audit' },
  employees: { service: 'employee', path: 'employees' },
  tasks: { service: 'task', path: 'tasks' },
};

@Injectable()
export class ReportDataClient {
  private readonly logger = new Logger('ReportDataClient');

  constructor(private readonly configService: ConfigService) {}

  async fetchRows(
    type: ReportType,
    params: Record<string, unknown>,
    maxRows: number,
  ): Promise<Record<string, unknown>[]> {
    const endpoint = ENDPOINTS[type];
    const baseUrlKey =
      endpoint.service === 'auth'
        ? 'services.authUrl'
        : endpoint.service === 'employee'
          ? 'services.employeeUrl'
          : 'services.taskUrl';
    const baseUrl = this.configService
      .getOrThrow<string>(baseUrlKey)
      .replace(/\/+$/, '');
    const token = this.configService.getOrThrow<string>(
      'security.internalApiKey',
    );

    const rows: Record<string, unknown>[] = [];
    let cursor: string | null = null;
    let page = 0;

    while (rows.length < maxRows && page < REPORT_MAX_FETCH_PAGES) {
      page += 1;
      const search = new URLSearchParams();
      for (const key of ALLOWED_QUERY_KEYS) {
        const value = params[key];
        if (
          typeof value === 'string' ||
          typeof value === 'number' ||
          typeof value === 'boolean'
        ) {
          const text = String(value).trim();
          if (text !== '') {
            search.set(key, text);
          }
        }
      }
      search.set(
        'limit',
        String(Math.min(REPORT_FETCH_PAGE_SIZE, maxRows - rows.length)),
      );
      if (cursor) {
        search.set('cursor', cursor);
      }
      const url = `${baseUrl}/api/internal/reports/${endpoint.path}?${search.toString()}`;
      let response: Response;
      try {
        response = await fetch(url, {
          headers: { 'x-internal-token': token },
          signal: AbortSignal.timeout(15_000),
        });
      } catch (error) {
        throw new Error(
          `Failed to reach ${endpoint.service}-service for ${type} report: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
      if (!response.ok) {
        throw new Error(
          `${endpoint.service}-service responded with HTTP ${response.status} for ${type} report`,
        );
      }
      const body = (await response.json()) as {
        data?: Record<string, unknown>[];
        nextCursor?: string | null;
      };
      const batch = Array.isArray(body.data) ? body.data : [];
      rows.push(...batch);
      cursor = body.nextCursor ?? null;
      if (!cursor || batch.length === 0) {
        break;
      }
    }

    if (page >= REPORT_MAX_FETCH_PAGES) {
      this.logger.warn(
        JSON.stringify({
          event: 'report.fetch.page_limit_reached',
          type,
          pages: page,
        }),
      );
    }
    return rows.slice(0, maxRows);
  }
}
