import type { EmployeeStatus, OrderStatus, ProductCategory, TaskStatus, UserRole } from '@/shared/types'
import type {
  EmailCampaignStatus,
  PaymentStatus,
  ReportFormat,
  ReportJobStatus,
  ReportType,
  SmsCampaignStatus,
  WebhookDeliveryStatus,
} from '@/shared/types/api'

export type SelectOption<T extends string | number | boolean = string> = {
  value: T
  label: string
}

export const USER_ROLES: UserRole[] = ['admin', 'manager', 'user']
export const ORDER_STATUSES: OrderStatus[] = ['pending', 'paid', 'shipped', 'delivered', 'cancelled']
export const EMPLOYEE_STATUSES: EmployeeStatus[] = ['active', 'inactive', 'on_leave']
export const TASK_STATUSES: TaskStatus[] = ['todo', 'in_progress', 'done']
export const PRODUCT_CATEGORIES: ProductCategory[] = ['electronics', 'books', 'home', 'sports', 'other']
export const PAYMENT_STATUSES: PaymentStatus[] = [
  'pending',
  'waiting_for_capture',
  'succeeded',
  'canceled',
  'failed',
  'refunded',
  'partially_refunded',
]
export const EMAIL_CAMPAIGN_STATUSES: EmailCampaignStatus[] = ['draft', 'scheduled', 'sending', 'sent', 'cancelled']
export const SMS_CAMPAIGN_STATUSES: SmsCampaignStatus[] = ['draft', 'scheduled', 'sending', 'sent', 'cancelled']
export const WEBHOOK_DELIVERY_STATUSES: WebhookDeliveryStatus[] = ['pending', 'success', 'failed']
export const REPORT_TYPES: ReportType[] = ['orders', 'products', 'payments', 'audit', 'employees', 'tasks']
export const REPORT_FORMATS: ReportFormat[] = ['pdf', 'xlsx', 'csv']
export const REPORT_JOB_STATUSES: ReportJobStatus[] = ['queued', 'processing', 'completed', 'failed', 'canceled']

export const toOptions = <T extends string>(values: readonly T[]): SelectOption<T>[] =>
  values.map((value) => ({ value, label: value }))

export const USER_ROLE_OPTIONS = toOptions(USER_ROLES)
export const ORDER_STATUS_OPTIONS = toOptions(ORDER_STATUSES)
export const EMPLOYEE_STATUS_OPTIONS = toOptions(EMPLOYEE_STATUSES)
export const TASK_STATUS_OPTIONS = toOptions(TASK_STATUSES)
export const PAYMENT_STATUS_OPTIONS = toOptions(PAYMENT_STATUSES)
export const EMAIL_CAMPAIGN_STATUS_OPTIONS = toOptions(EMAIL_CAMPAIGN_STATUSES)
export const SMS_CAMPAIGN_STATUS_OPTIONS = toOptions(SMS_CAMPAIGN_STATUSES)
export const WEBHOOK_DELIVERY_STATUS_OPTIONS = toOptions(WEBHOOK_DELIVERY_STATUSES)
export const REPORT_JOB_STATUS_OPTIONS = toOptions(REPORT_JOB_STATUSES)

export const REPORT_TYPE_OPTIONS: SelectOption<ReportType>[] = [
  { value: 'orders', label: 'Orders' },
  { value: 'products', label: 'Products' },
  { value: 'payments', label: 'Payments' },
  { value: 'audit', label: 'Audit' },
  { value: 'employees', label: 'Employees' },
  { value: 'tasks', label: 'Tasks' },
]

export const REPORT_MANAGER_TYPES: readonly ReportType[] = ['orders', 'products', 'tasks']
export const REPORT_MANAGER_TYPE_OPTIONS: SelectOption<ReportType>[] = REPORT_TYPE_OPTIONS.filter((option) =>
  REPORT_MANAGER_TYPES.includes(option.value),
)

export const REPORT_FORMAT_OPTIONS: SelectOption<ReportFormat>[] = [
  { value: 'pdf', label: 'PDF' },
  { value: 'xlsx', label: 'Excel (XLSX)' },
  { value: 'csv', label: 'CSV' },
]

export const PRODUCT_CATEGORY_OPTIONS: SelectOption<ProductCategory>[] = [
  { value: 'electronics', label: 'Electronics' },
  { value: 'books', label: 'Books' },
  { value: 'home', label: 'Home' },
  { value: 'sports', label: 'Sports' },
  { value: 'other', label: 'Other' },
]

export const ACTIVE_OPTIONS: SelectOption<boolean>[] = [
  { value: true, label: 'active' },
  { value: false, label: 'inactive' },
]

export const SORT_ORDER_OPTIONS: SelectOption<'asc' | 'desc'>[] = [
  { value: 'asc', label: 'ASC' },
  { value: 'desc', label: 'DESC' },
]

export const ORDER_NEXT_STATUSES: Record<OrderStatus, OrderStatus[]> = {
  pending: ['paid'],
  paid: ['shipped'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
}

export const STATUS_COLORS = {
  order: {
    pending: 'gold',
    paid: 'blue',
    shipped: 'geekblue',
    delivered: 'green',
    cancelled: 'red',
  },
  employee: {
    active: 'green',
    inactive: 'default',
    on_leave: 'gold',
  },
  task: {
    todo: 'default',
    in_progress: 'blue',
    done: 'green',
  },
  role: {
    admin: 'red',
    manager: 'blue',
    user: 'default',
  },
  payment: {
    pending: 'gold',
    waiting_for_capture: 'blue',
    succeeded: 'green',
    canceled: 'default',
    failed: 'red',
    refunded: 'purple',
    partially_refunded: 'orange',
  },
  campaign: {
    draft: 'default',
    scheduled: 'gold',
    sending: 'blue',
    sent: 'green',
    cancelled: 'red',
  },
  report: {
    queued: 'gold',
    processing: 'blue',
    completed: 'green',
    failed: 'red',
    canceled: 'default',
  },
  webhook: {
    pending: 'gold',
    success: 'green',
    failed: 'red',
  },
  delivery: {
    queued: 'gold',
    sent: 'blue',
    delivered: 'green',
    bounced: 'red',
    complained: 'red',
    failed: 'red',
    cancelled: 'default',
  },
} satisfies Record<string, Record<string, string>>
