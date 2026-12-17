import { http, rawHttp } from '@/shared/api/http'
import type {
  AuditListResponse,
  AuthMeResponse,
  AuthResponse,
  ChatMessage,
  ChatMessageListResponse,
  CreateUserPayload,
  Department,
  DepartmentListResponse,
  Employee,
  EmployeeListResponse,
  ForgotPasswordPayload,
  LoginPayload,
  Order,
  OrderListResponse,
  Product,
  ProductListResponse,
  ProductV2,
  ProductV2ListResponse,
  QueryParams,
  RegisterPayload,
  ResetPasswordPayload,
  Task,
  TaskListResponse,
  UpdateProfilePayload,
  UpdateUserPayload,
  User,
  UserListResponse,
} from '@/shared/types/api'

export const authApi = {
  login: (payload: LoginPayload) => http.post<AuthResponse>('/v1/auth/login', payload).then((r) => r.data),
  register: (payload: RegisterPayload) => http.post<AuthResponse>('/v1/auth/register', payload).then((r) => r.data),
  refresh: (refreshToken: string) =>
    rawHttp.post<AuthResponse>('/v1/auth/refresh', { refreshToken }).then((r) => r.data),
  logout: () => http.post<{ message?: string } | void>('/v1/auth/logout').then((r) => r.data),
  me: () => http.get<AuthMeResponse>('/v1/auth/me').then((r) => r.data.data),
  forgotPassword: (payload: ForgotPasswordPayload) =>
    http
      .post<{ message?: string; code?: string; devCode?: string }>('/v1/auth/forgot-password', payload)
      .then((r) => r.data),
  resetPassword: (payload: ResetPasswordPayload) =>
    http.post<{ message?: string }>('/v1/auth/reset-password', payload).then((r) => r.data),
}

export const usersApi = {
  list: (params?: QueryParams) => http.get<UserListResponse>('/v1/users', { params }).then((r) => r.data),
  get: (id: number) => http.get<{ data: User }>(`/v1/users/${id}`).then((r) => r.data.data),
  me: () => http.get<{ data: User }>('/v1/users/me').then((r) => r.data.data),
  updateMe: (payload: UpdateProfilePayload) =>
    http.patch<{ data: User }>('/v1/users/me', payload).then((r) => r.data.data),
  create: (payload: CreateUserPayload) => http.post<{ data: User }>('/v1/users', payload).then((r) => r.data.data),
  update: (id: number, payload: UpdateUserPayload) =>
    http.patch<{ data: User }>(`/v1/users/${id}`, payload).then((r) => r.data.data),
  remove: (id: number) => http.delete<{ data: User }>(`/v1/users/${id}`).then((r) => r.data.data),
}

export const productsApi = {
  listV1: (params?: QueryParams) => http.get<ProductListResponse>('/v1/products', { params }).then((r) => r.data),
  getV1: (id: number) => http.get<{ data: Product }>(`/v1/products/${id}`).then((r) => r.data.data),
  createV1: (
    payload: Partial<Product> & { sku: string; name: string; price: number; stock: number; category: string },
  ) => http.post<{ data: Product }>('/v1/products', payload).then((r) => r.data.data),
  updateV1: (id: number, payload: Partial<Product>) =>
    http.patch<{ data: Product }>(`/v1/products/${id}`, payload).then((r) => r.data.data),
  removeV1: (id: number) => http.delete<{ data: Product }>(`/v1/products/${id}`).then((r) => r.data.data),

  listV2: (params?: QueryParams) => http.get<ProductV2ListResponse>('/v2/products', { params }).then((r) => r.data),
  getV2: (id: number) => http.get<{ item: ProductV2 }>(`/v2/products/${id}`).then((r) => r.data.item),
  createV2: (
    payload: Partial<Product> & { sku: string; name: string; price: number; stock: number; category: string },
  ) => http.post<{ item: ProductV2 }>('/v2/products', payload).then((r) => r.data.item),
  updateV2: (id: number, payload: Partial<Product>) =>
    http.patch<{ item: ProductV2 }>(`/v2/products/${id}`, payload).then((r) => r.data.item),
  removeV2: (id: number) => http.delete<{ item: ProductV2 }>(`/v2/products/${id}`).then((r) => r.data.item),
}

export const ordersApi = {
  list: (params?: QueryParams) => http.get<OrderListResponse>('/v1/orders', { params }).then((r) => r.data),
  get: (id: number) => http.get<{ data: Order }>(`/v1/orders/${id}`).then((r) => r.data.data),
  create: (payload: { shippingAddress: string; notes?: string; items: { productId: number; quantity: number }[] }) =>
    http.post<{ data: Order }>('/v1/orders', payload).then((r) => r.data.data),
  updateStatus: (id: number, status: string) =>
    http.patch<{ data: Order }>(`/v1/orders/${id}/status`, { status }).then((r) => r.data.data),
  cancel: (id: number) => http.delete<{ data: Order }>(`/v1/orders/${id}`).then((r) => r.data.data),
}

// Departments/employees/tasks controllers return raw entities (not { data }) for item endpoints.
export const departmentsApi = {
  list: (params?: QueryParams) => http.get<DepartmentListResponse>('/v1/departments', { params }).then((r) => r.data),
  get: (id: number) => http.get<Department>(`/v1/departments/${id}`).then((r) => r.data),
  create: (payload: { name: string; description?: string; isActive?: boolean }) =>
    http.post<Department>('/v1/departments', payload).then((r) => r.data),
  update: (id: number, payload: Partial<{ name: string; description?: string; isActive?: boolean }>) =>
    http.patch<Department>(`/v1/departments/${id}`, payload).then((r) => r.data),
  remove: (id: number) => http.delete<Department>(`/v1/departments/${id}`).then((r) => r.data),
}

export const employeesApi = {
  list: (params?: QueryParams) => http.get<EmployeeListResponse>('/v1/employees', { params }).then((r) => r.data),
  get: (id: number) => http.get<Employee>(`/v1/employees/${id}`).then((r) => r.data),
  create: (payload: Partial<Employee> & { name: string; email: string }) =>
    http.post<Employee>('/v1/employees', payload).then((r) => r.data),
  update: (id: number, payload: Partial<Employee>) =>
    http.patch<Employee>(`/v1/employees/${id}`, payload).then((r) => r.data),
  remove: (id: number) => http.delete<{ deleted: true; id: number }>(`/v1/employees/${id}`).then((r) => r.data),
  uploadImage: (id: number, file: File) => {
    const fd = new FormData()
    fd.append('image', file)
    return http
      .post<{ employee: Employee; image: { key: string; url: string } }>(`/v1/employees/${id}/image`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data)
  },
  deleteImage: (id: number) =>
    http.delete<{ employee: Employee; image: null }>(`/v1/employees/${id}/image`).then((r) => r.data),
}

export const tasksApi = {
  list: (params?: QueryParams) => http.get<TaskListResponse>('/v1/tasks', { params }).then((r) => r.data),
  get: (id: number) => http.get<Task>(`/v1/tasks/${id}`).then((r) => r.data),
  create: (payload: { title: string; description?: string; status?: string; assignedEmployeeId?: number }) =>
    http.post<Task>('/v1/tasks', payload).then((r) => r.data),
  update: (
    id: number,
    payload: Partial<{ title: string; description?: string; status?: string; assignedEmployeeId?: number | null }>,
  ) => http.patch<Task>(`/v1/tasks/${id}`, payload).then((r) => r.data),
  remove: (id: number) => http.delete<{ deleted: true; id: number }>(`/v1/tasks/${id}`).then((r) => r.data),
}

export const auditApi = {
  list: (params?: QueryParams) => http.get<AuditListResponse>('/v1/audit-logs', { params }).then((r) => r.data),
}

export const chatApi = {
  list: (params?: QueryParams) =>
    http.get<ChatMessageListResponse>('/v1/chat/messages', { params }).then((r) => r.data),
  send: (content: string) =>
    http.post<{ data: ChatMessage }>('/v1/chat/messages', { content }).then((r) => r.data.data),
}

export const systemApi = {
  info: () => http.get('/', { baseURL: '' }).then((r) => r.data),
  health: () => http.get('/health', { baseURL: '' }).then((r) => r.data),
  healthRedis: () => http.get('/v1/health/redis').then((r) => r.data),
}
