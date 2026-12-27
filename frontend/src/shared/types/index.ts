export type UserRole = 'admin' | 'manager' | 'user'

export type OrderStatus = 'pending' | 'paid' | 'shipped' | 'delivered' | 'cancelled'
export type TaskStatus = 'todo' | 'in_progress' | 'done'
export type EmployeeStatus = 'active' | 'inactive' | 'on_leave'
export type ProductCategory = 'electronics' | 'books' | 'home' | 'sports' | 'other'

export interface User {
  id: number
  name: string
  email: string
  phone?: string | null
  role: UserRole
  isActive: boolean
  passwordSet?: boolean
  createdAt: string
  updatedAt: string
}

export interface AuthResponse {
  accessToken: string
  refreshToken: string
  tokenType: string
  expiresIn: number
  refreshExpiresIn: number
  user: User
}

export interface PaginationMeta {
  page: number
  limit: number
  total: number
  totalPages: number
  hasNextPage: boolean
  hasPreviousPage: boolean
}

export interface PaginatedResponse<T> {
  data: T[]
  meta: PaginationMeta
}

export interface ApiErrorBody {
  statusCode: number
  error: string
  message: string | string[]
  path: string
  method: string
  timestamp: string
  requestId: string
}
