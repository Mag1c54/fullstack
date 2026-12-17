import type {
  AuthResponse,
  EmployeeStatus,
  OrderStatus,
  PaginatedResponse,
  PaginationMeta,
  ProductCategory,
  TaskStatus,
  User,
  UserRole,
} from '@/shared/types'

export interface LoginPayload {
  email: string
  password: string
}
export interface RegisterPayload {
  name: string
  email: string
  password: string
}
export interface ForgotPasswordPayload {
  email: string
}
export interface ResetPasswordPayload {
  email: string
  code: string
  newPassword: string
}
export interface CreateUserPayload {
  name: string
  email: string
  password: string
  role?: UserRole
}
export interface UpdateUserPayload {
  name?: string
  email?: string
  password?: string
  role?: UserRole
  isActive?: boolean
}
export interface UpdateProfilePayload {
  name?: string
}

export interface Product {
  id: number
  sku: string
  name: string
  description: string | null
  price: number | string
  stock: number
  category: ProductCategory
  rating: number | string | null
  isActive: boolean
  createdAt: string
  updatedAt: string
}
export interface ProductV2 extends Product {
  inStock: boolean
  priceFormatted: string
  categoryLabel: string
}

export interface OrderItem {
  id: number
  orderId: number
  productId: number
  productName: string
  productSku: string
  quantity: number
  unitPrice: number | string
  createdAt: string
  product?: Product
}
export interface Order {
  id: number
  orderNumber: string
  status: OrderStatus
  total: number | string
  shippingAddress: string
  notes: string | null
  userId: number
  user?: User
  items: OrderItem[]
  createdAt: string
  updatedAt: string
}

export interface Department {
  id: number
  name: string
  description: string | null
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface Employee {
  id: number
  name: string
  email: string
  position: string | null
  salary: number | string | null
  status: EmployeeStatus
  imageKey: string | null
  departmentId: number | null
  department?: Department | null
  createdAt: string
  updatedAt: string
}

export interface Task {
  id: number
  title: string
  description: string | null
  status: TaskStatus
  assignedEmployeeId: number | null
  assignedEmployee?: Employee | null
  createdAt: string
  updatedAt: string
}

export interface AuditLog {
  id: number
  action: string
  actorId: number | null
  entityType: string | null
  entityId: string | null
  requestId: string | null
  metadata: Record<string, unknown> | null
  createdAt: string
  actor?: User | null
}

export interface ChatUser {
  id: number
  name: string
  email: string
  role: UserRole
}

export interface ChatMessage {
  id: number
  content: string
  authorId: number
  author: User
  createdAt: string
}

export interface ChatMessageEvent {
  data: ChatMessage
}

export interface ChatPresenceEvent {
  data: ChatUser[]
}

export interface ChatTypingEvent {
  data: {
    user: ChatUser
    isTyping: boolean
  }
}

export interface ChatSendPayload {
  content: string
}

export type ChatSendAck = { ok: true; data: ChatMessage } | { ok: false; error: string }

export interface QueryParams {
  page?: number
  limit?: number
  search?: string
  sortBy?: string
  order?: 'asc' | 'desc'
  [key: string]: string | number | boolean | undefined
}

export type AuthMeResponse = { data: User }
export type UserListResponse = PaginatedResponse<User>
export type ProductListResponse = PaginatedResponse<Product>
export type ProductV2ListResponse = { items: ProductV2[]; pagination: PaginationMeta }
export type OrderListResponse = PaginatedResponse<Order>
export type AuditListResponse = PaginatedResponse<AuditLog>
export type ChatMessageListResponse = PaginatedResponse<ChatMessage>

// Departments/employees/tasks return { items, meta } directly from the service.
export type DepartmentListResponse = { items: Department[]; meta: PaginationMeta }
export type EmployeeListResponse = { items: Employee[]; meta: PaginationMeta }
export type TaskListResponse = { items: Task[]; meta: PaginationMeta }

export type { AuthResponse, EmployeeStatus, OrderStatus, ProductCategory, TaskStatus, User, UserRole }
