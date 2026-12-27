export const REPORT_TYPES = [
  'orders',
  'products',
  'payments',
  'audit',
  'employees',
  'tasks',
] as const;

export type ReportType = (typeof REPORT_TYPES)[number];

export const REPORT_FORMATS = ['pdf', 'xlsx', 'csv'] as const;

export type ReportFormat = (typeof REPORT_FORMATS)[number];

export const REPORT_JOB_STATUSES = [
  'queued',
  'processing',
  'completed',
  'failed',
  'canceled',
] as const;

export type ReportJobStatus = (typeof REPORT_JOB_STATUSES)[number];

export interface ReportColumnDefinition {
  key: string;
  header: string;
  width: number;
}

export interface ReportTypeDefinition {
  title: string;
  columns: ReportColumnDefinition[];
}

export const REPORT_TYPE_DEFINITIONS: Record<ReportType, ReportTypeDefinition> =
  {
    orders: {
      title: 'Orders report',
      columns: [
        { key: 'id', header: 'ID', width: 8 },
        { key: 'orderNumber', header: 'Order number', width: 20 },
        { key: 'status', header: 'Status', width: 14 },
        { key: 'total', header: 'Total', width: 12 },
        { key: 'shippingAddress', header: 'Shipping address', width: 32 },
        { key: 'userName', header: 'Customer', width: 22 },
        { key: 'userEmail', header: 'Email', width: 26 },
        { key: 'createdAt', header: 'Created at', width: 24 },
      ],
    },
    products: {
      title: 'Products report',
      columns: [
        { key: 'id', header: 'ID', width: 8 },
        { key: 'sku', header: 'SKU', width: 18 },
        { key: 'name', header: 'Name', width: 30 },
        { key: 'category', header: 'Category', width: 18 },
        { key: 'price', header: 'Price', width: 12 },
        { key: 'stock', header: 'Stock', width: 10 },
        { key: 'rating', header: 'Rating', width: 10 },
        { key: 'isActive', header: 'Active', width: 10 },
        { key: 'createdAt', header: 'Created at', width: 24 },
      ],
    },
    payments: {
      title: 'Payments report',
      columns: [
        { key: 'id', header: 'ID', width: 18 },
        { key: 'orderId', header: 'Order ID', width: 10 },
        { key: 'userId', header: 'User ID', width: 10 },
        { key: 'provider', header: 'Provider', width: 14 },
        { key: 'amountMinor', header: 'Amount (minor)', width: 16 },
        { key: 'currency', header: 'Currency', width: 10 },
        { key: 'status', header: 'Status', width: 14 },
        { key: 'createdAt', header: 'Created at', width: 24 },
        { key: 'paidAt', header: 'Paid at', width: 24 },
      ],
    },
    audit: {
      title: 'Audit report',
      columns: [
        { key: 'id', header: 'ID', width: 8 },
        { key: 'action', header: 'Action', width: 28 },
        { key: 'actorId', header: 'Actor ID', width: 10 },
        { key: 'entityType', header: 'Entity type', width: 18 },
        { key: 'entityId', header: 'Entity ID', width: 16 },
        { key: 'createdAt', header: 'Created at', width: 24 },
      ],
    },
    employees: {
      title: 'Employees report',
      columns: [
        { key: 'id', header: 'ID', width: 8 },
        { key: 'name', header: 'Name', width: 26 },
        { key: 'email', header: 'Email', width: 28 },
        { key: 'position', header: 'Position', width: 22 },
        { key: 'salary', header: 'Salary', width: 12 },
        { key: 'status', header: 'Status', width: 14 },
        { key: 'departmentName', header: 'Department', width: 22 },
        { key: 'createdAt', header: 'Created at', width: 24 },
      ],
    },
    tasks: {
      title: 'Tasks report',
      columns: [
        { key: 'id', header: 'ID', width: 8 },
        { key: 'title', header: 'Title', width: 38 },
        { key: 'status', header: 'Status', width: 16 },
        { key: 'assignedEmployeeId', header: 'Assignee ID', width: 14 },
        { key: 'createdAt', header: 'Created at', width: 24 },
        { key: 'updatedAt', header: 'Updated at', width: 24 },
      ],
    },
  };

export const REPORT_MIME_TYPES: Record<ReportFormat, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
};

export const REPORT_EXTENSIONS: Record<ReportFormat, string> = {
  pdf: 'pdf',
  xlsx: 'xlsx',
  csv: 'csv',
};

export const REPORT_MAX_ATTEMPTS = 2;
export const REPORT_RATE_LIMIT_MAX = 10;
export const REPORT_RATE_LIMIT_WINDOW_SECONDS = 60;
export const REPORT_RATE_LIMIT_PREFIX = 'report:rate-limit:';
export const REPORT_JOB_ID_PREFIX = 'report-job-';
export const REPORT_FETCH_PAGE_SIZE = 1000;
export const REPORT_MAX_FETCH_PAGES = 200;
export const REPORT_MAX_ROWS_LIMIT = 50_000;
export const REPORT_MAX_SCHEDULES_PER_USER = 20;
export const REPORT_SCHEDULE_LOCK_KEY = 'report:schedules:lock';
export const REPORT_SCHEDULE_LOCK_TTL_SECONDS = 55;

export const REPORT_MANAGER_TYPES: readonly ReportType[] = [
  'orders',
  'products',
  'tasks',
];

export const REPORT_ADMIN_ONLY_TYPES: readonly ReportType[] = [
  'payments',
  'audit',
  'employees',
];
