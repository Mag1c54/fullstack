import type { EmployeeStatus, OrderStatus, ProductCategory, TaskStatus, UserRole } from '@/shared/types'

export type SelectOption<T extends string | number | boolean = string> = {
  value: T
  label: string
}

export const USER_ROLES: UserRole[] = ['admin', 'manager', 'user']
export const ORDER_STATUSES: OrderStatus[] = ['pending', 'paid', 'shipped', 'delivered', 'cancelled']
export const EMPLOYEE_STATUSES: EmployeeStatus[] = ['active', 'inactive', 'on_leave']
export const TASK_STATUSES: TaskStatus[] = ['todo', 'in_progress', 'done']
export const PRODUCT_CATEGORIES: ProductCategory[] = ['electronics', 'books', 'home', 'sports', 'other']

export const toOptions = <T extends string>(values: readonly T[]): SelectOption<T>[] =>
  values.map((value) => ({ value, label: value }))

export const USER_ROLE_OPTIONS = toOptions(USER_ROLES)
export const ORDER_STATUS_OPTIONS = toOptions(ORDER_STATUSES)
export const EMPLOYEE_STATUS_OPTIONS = toOptions(EMPLOYEE_STATUSES)
export const TASK_STATUS_OPTIONS = toOptions(TASK_STATUSES)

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
} satisfies Record<string, Record<string, string>>
