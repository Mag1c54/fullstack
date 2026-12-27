import { http, rawHttp } from '@/shared/api/http'
import type {
  AuditListResponse,
  AuthMeResponse,
  AuthResponse,
  ChatMessage,
  ChatMessageListResponse,
  CreateEmailCampaignPayload,
  CreateEmailTemplatePayload,
  CreatePaymentPayload,
  CreateReportJobPayload,
  CreateReportSchedulePayload,
  CreateSmsCampaignPayload,
  CreateSmsTemplatePayload,
  CreateUserPayload,
  CreateWebhookEndpointPayload,
  Department,
  DepartmentListResponse,
  DisableMfaPayload,
  EmailCampaign,
  EmailCampaignListResponse,
  EmailDeliveryListResponse,
  EmailSuppression,
  EmailSuppressionListResponse,
  EmailTemplate,
  EmailTemplateListResponse,
  Employee,
  EmployeeListResponse,
  ForgotPasswordPayload,
  ForgotPasswordResponse,
  LoginPayload,
  LoginResult,
  MfaEnableResponse,
  MfaSetupResponse,
  MfaStatus,
  NotificationItem,
  NotificationListResponse,
  NotificationPreference,
  NotificationPreferenceInput,
  OAuthAccount,
  OAuthProviderInfo,
  Order,
  OrderListResponse,
  OtpRequestResponse,
  Payment,
  PaymentListResponse,
  PaymentRefund,
  Product,
  ProductListResponse,
  ProductV2,
  ProductV2ListResponse,
  QueryParams,
  RefundPaymentPayload,
  RegisterPayload,
  ReportJob,
  ReportJobListResponse,
  ReportSchedule,
  ReportScheduleListResponse,
  RequestOtpPayload,
  ResetPasswordPayload,
  SmsCampaign,
  SmsCampaignListResponse,
  SmsMessageListResponse,
  SmsOptOut,
  SmsOptOutListResponse,
  SmsTemplate,
  SmsTemplateListResponse,
  Task,
  TaskListResponse,
  UpdateEmailTemplatePayload,
  UpdateProfilePayload,
  UpdateReportSchedulePayload,
  UpdateSmsTemplatePayload,
  UpdateUserPayload,
  UpdateWebhookEndpointPayload,
  User,
  UserListResponse,
  VerifyMfaPayload,
  VerifyOtpPayload,
  VerifyOtpResult,
  WebhookDelivery,
  WebhookDeliveryDetail,
  WebhookDeliveryListResponse,
  WebhookEndpoint,
  WebhookEndpointListResponse,
  WebhookEndpointSecret,
  WebhookEndpointWithSecret,
  WebhookEventsResponse,
} from '@/shared/types/api'

export const authApi = {
  login: (payload: LoginPayload) => http.post<LoginResult>('/v1/auth/login', payload).then((r) => r.data),
  register: (payload: RegisterPayload) => http.post<AuthResponse>('/v1/auth/register', payload).then((r) => r.data),
  refresh: (refreshToken: string) =>
    rawHttp.post<AuthResponse>('/v1/auth/refresh', { refreshToken }).then((r) => r.data),
  logout: () => http.post<{ message?: string } | void>('/v1/auth/logout').then((r) => r.data),
  me: () => http.get<AuthMeResponse>('/v1/auth/me').then((r) => r.data.data),
  forgotPassword: (payload: ForgotPasswordPayload) =>
    http.post<ForgotPasswordResponse>('/v1/auth/forgot-password', payload).then((r) => r.data),
  resetPassword: (payload: ResetPasswordPayload) =>
    http.post<{ success: true }>('/v1/auth/reset-password', payload).then((r) => r.data),
}

export const otpApi = {
  request: (payload: RequestOtpPayload) =>
    http.post<OtpRequestResponse>('/v1/auth/otp/request', payload).then((r) => r.data),
  verify: (payload: VerifyOtpPayload) => http.post<VerifyOtpResult>('/v1/auth/otp/verify', payload).then((r) => r.data),
}

export const mfaApi = {
  status: () => http.get<{ data: MfaStatus }>('/v1/auth/mfa/status').then((r) => r.data.data),
  setup: () => http.post<{ data: MfaSetupResponse }>('/v1/auth/mfa/setup').then((r) => r.data.data),
  enable: (code: string) =>
    http.post<{ data: MfaEnableResponse }>('/v1/auth/mfa/enable', { code }).then((r) => r.data.data),
  disable: (payload: DisableMfaPayload) =>
    http.post<{ data: { success: true } }>('/v1/auth/mfa/disable', payload).then((r) => r.data.data),
  verify: (payload: VerifyMfaPayload) => http.post<AuthResponse>('/v1/auth/mfa/verify', payload).then((r) => r.data),
}

export const oauthApi = {
  providers: () => http.get<{ data: OAuthProviderInfo[] }>('/v1/auth/oauth/providers').then((r) => r.data.data),
  accounts: () => http.get<{ data: OAuthAccount[] }>('/v1/auth/oauth/accounts').then((r) => r.data.data),
  unlink: (provider: string) =>
    http.delete<{ data: { success: true } }>(`/v1/auth/oauth/accounts/${provider}`).then((r) => r.data.data),
  exchange: (provider: string, code: string) =>
    http.post<LoginResult>(`/v1/auth/oauth/${provider}/exchange`, { code }).then((r) => r.data),
  link: (provider: string) =>
    http.post<{ data: { url: string } }>(`/v1/auth/oauth/${provider}/link`).then((r) => r.data.data.url),
  startUrl: (provider: string) => `${http.defaults.baseURL ?? ''}/v1/auth/oauth/${provider}/start`,
}

export const notificationsApi = {
  list: (params?: QueryParams) =>
    http.get<NotificationListResponse>('/v1/notifications', { params }).then((r) => r.data),
  unreadCount: () =>
    http.get<{ data: { count: number } }>('/v1/notifications/unread-count').then((r) => r.data.data.count),
  preferences: () =>
    http.get<{ data: NotificationPreference[] }>('/v1/notifications/preferences').then((r) => r.data.data),
  updatePreferences: (preferences: NotificationPreferenceInput[]) =>
    http
      .patch<{ data: NotificationPreference[] }>('/v1/notifications/preferences', { preferences })
      .then((r) => r.data.data),
  markRead: (id: string) =>
    http.patch<{ data: NotificationItem | null }>(`/v1/notifications/${id}/read`).then((r) => r.data.data),
  markAllRead: () => http.post<{ data: { updated: number } }>('/v1/notifications/read-all').then((r) => r.data.data),
  remove: (id: string) => http.delete<{ data: { success: true } }>(`/v1/notifications/${id}`).then((r) => r.data.data),
}

export const emailApi = {
  listTemplates: (params?: QueryParams) =>
    http.get<EmailTemplateListResponse>('/v1/email/templates', { params }).then((r) => r.data),
  createTemplate: (payload: CreateEmailTemplatePayload) =>
    http.post<{ data: EmailTemplate }>('/v1/email/templates', payload).then((r) => r.data.data),
  updateTemplate: (id: string, payload: UpdateEmailTemplatePayload) =>
    http.patch<{ data: EmailTemplate }>(`/v1/email/templates/${id}`, payload).then((r) => r.data.data),
  removeTemplate: (id: string) =>
    http.delete<{ data: { success: true } }>(`/v1/email/templates/${id}`).then((r) => r.data.data),
  listCampaigns: (params?: QueryParams) =>
    http.get<EmailCampaignListResponse>('/v1/email/campaigns', { params }).then((r) => r.data),
  createCampaign: (payload: CreateEmailCampaignPayload) =>
    http.post<{ data: EmailCampaign }>('/v1/email/campaigns', payload).then((r) => r.data.data),
  removeCampaign: (id: string) =>
    http.delete<{ data: { success: true } }>(`/v1/email/campaigns/${id}`).then((r) => r.data.data),
  testCampaign: (id: string, email: string) =>
    http.post<{ data: unknown }>(`/v1/email/campaigns/${id}/test`, { email }).then((r) => r.data.data),
  sendCampaign: (id: string) =>
    http.post<{ data: EmailCampaign }>(`/v1/email/campaigns/${id}/send`).then((r) => r.data.data),
  cancelCampaign: (id: string) =>
    http.post<{ data: EmailCampaign }>(`/v1/email/campaigns/${id}/cancel`).then((r) => r.data.data),
  deliveries: (id: string, params?: QueryParams) =>
    http.get<EmailDeliveryListResponse>(`/v1/email/campaigns/${id}/deliveries`, { params }).then((r) => r.data),
  listSuppressions: (params?: QueryParams) =>
    http.get<EmailSuppressionListResponse>('/v1/email/suppressions', { params }).then((r) => r.data),
  addSuppression: (payload: { email: string; reason?: string; source?: string }) =>
    http.post<{ data: EmailSuppression }>('/v1/email/suppressions', payload).then((r) => r.data.data),
  removeSuppression: (id: string) =>
    http.delete<{ data: { success: true } }>(`/v1/email/suppressions/${id}`).then((r) => r.data.data),
}

export const smsApi = {
  listTemplates: (params?: QueryParams) =>
    http.get<SmsTemplateListResponse>('/v1/sms/templates', { params }).then((r) => r.data),
  createTemplate: (payload: CreateSmsTemplatePayload) =>
    http.post<{ data: SmsTemplate }>('/v1/sms/templates', payload).then((r) => r.data.data),
  updateTemplate: (id: string, payload: UpdateSmsTemplatePayload) =>
    http.patch<{ data: SmsTemplate }>(`/v1/sms/templates/${id}`, payload).then((r) => r.data.data),
  removeTemplate: (id: string) =>
    http.delete<{ data: { success: true } }>(`/v1/sms/templates/${id}`).then((r) => r.data.data),
  listCampaigns: (params?: QueryParams) =>
    http.get<SmsCampaignListResponse>('/v1/sms/campaigns', { params }).then((r) => r.data),
  createCampaign: (payload: CreateSmsCampaignPayload) =>
    http.post<{ data: SmsCampaign }>('/v1/sms/campaigns', payload).then((r) => r.data.data),
  removeCampaign: (id: string) =>
    http.delete<{ data: { success: true } }>(`/v1/sms/campaigns/${id}`).then((r) => r.data.data),
  testCampaign: (id: string, phone: string) =>
    http.post<{ data: unknown }>(`/v1/sms/campaigns/${id}/test`, { phone }).then((r) => r.data.data),
  sendCampaign: (id: string) =>
    http.post<{ data: SmsCampaign }>(`/v1/sms/campaigns/${id}/send`).then((r) => r.data.data),
  cancelCampaign: (id: string) =>
    http.post<{ data: SmsCampaign }>(`/v1/sms/campaigns/${id}/cancel`).then((r) => r.data.data),
  campaignMessages: (id: string, params?: QueryParams) =>
    http.get<SmsMessageListResponse>(`/v1/sms/campaigns/${id}/messages`, { params }).then((r) => r.data),
  listMessages: (params?: QueryParams) =>
    http.get<SmsMessageListResponse>('/v1/sms/messages', { params }).then((r) => r.data),
  listOptOuts: (params?: QueryParams) =>
    http.get<SmsOptOutListResponse>('/v1/sms/opt-outs', { params }).then((r) => r.data),
  addOptOut: (payload: { phone: string; source?: string }) =>
    http.post<{ data: SmsOptOut }>('/v1/sms/opt-outs', payload).then((r) => r.data.data),
  removeOptOut: (id: string) =>
    http.delete<{ data: { success: true } }>(`/v1/sms/opt-outs/${id}`).then((r) => r.data.data),
}

export const paymentsApi = {
  list: (params?: QueryParams) => http.get<PaymentListResponse>('/v1/payments', { params }).then((r) => r.data),
  get: (id: string) => http.get<{ data: Payment }>(`/v1/payments/${id}`).then((r) => r.data.data),
  create: (payload: CreatePaymentPayload, idempotencyKey?: string) =>
    http
      .post<{ data: Payment }>('/v1/payments', payload, {
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      })
      .then((r) => r.data.data),
  refund: (id: string, payload: RefundPaymentPayload, idempotencyKey?: string) =>
    http
      .post<{ data: PaymentRefund }>(`/v1/payments/${id}/refund`, payload, {
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      })
      .then((r) => r.data.data),
  confirmMock: (id: string) => http.post<{ data: Payment }>(`/v1/payments/${id}/mock/confirm`).then((r) => r.data.data),
}

export function parseContentDispositionFileName(disposition: string | undefined): string | null {
  if (!disposition) return null
  const encoded = disposition.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;]+)/i)
  if (encoded?.[1]) {
    const raw = encoded[1].trim().replace(/^"|"$/g, '')
    try {
      return decodeURIComponent(raw)
    } catch {
      return raw
    }
  }
  const quoted = disposition.match(/filename\s*=\s*"((?:[^"\\]|\\.)*)"/i)
  if (quoted?.[1]) return quoted[1].replace(/\\(.)/g, '$1')
  const bare = disposition.match(/filename\s*=\s*([^;]+)/i)
  const value = bare?.[1]?.trim()
  return value ? value.replace(/^"|"$/g, '') : null
}

export const reportsApi = {
  listJobs: (params?: QueryParams) =>
    http.get<ReportJobListResponse>('/v1/reports/jobs', { params }).then((r) => r.data),
  createJob: (payload: CreateReportJobPayload) =>
    http.post<{ data: ReportJob }>('/v1/reports/jobs', payload).then((r) => r.data.data),
  getJob: (id: string) => http.get<{ data: ReportJob }>(`/v1/reports/jobs/${id}`).then((r) => r.data.data),
  removeJob: (id: string) =>
    http.delete<{ data: { success: true } }>(`/v1/reports/jobs/${id}`).then((r) => r.data.data),
  downloadJob: async (id: string): Promise<{ blob: Blob; fileName: string | null }> => {
    const response = await http.get<Blob>(`/v1/reports/jobs/${id}/download`, { responseType: 'blob' })
    const disposition = response.headers?.['content-disposition'] as string | undefined
    return { blob: response.data, fileName: parseContentDispositionFileName(disposition) }
  },
  listSchedules: (params?: QueryParams) =>
    http.get<ReportScheduleListResponse>('/v1/reports/schedules', { params }).then((r) => r.data),
  createSchedule: (payload: CreateReportSchedulePayload) =>
    http.post<{ data: ReportSchedule }>('/v1/reports/schedules', payload).then((r) => r.data.data),
  updateSchedule: (id: string, payload: UpdateReportSchedulePayload) =>
    http.patch<{ data: ReportSchedule }>(`/v1/reports/schedules/${id}`, payload).then((r) => r.data.data),
  removeSchedule: (id: string) =>
    http.delete<{ data: { success: true } }>(`/v1/reports/schedules/${id}`).then((r) => r.data.data),
}

export const webhooksApi = {
  listEndpoints: (params?: QueryParams) =>
    http.get<WebhookEndpointListResponse>('/v1/webhooks/endpoints', { params }).then((r) => r.data),
  createEndpoint: (payload: CreateWebhookEndpointPayload) =>
    http.post<{ data: WebhookEndpointWithSecret }>('/v1/webhooks/endpoints', payload).then((r) => r.data.data),
  getEndpoint: (id: string) =>
    http.get<{ data: WebhookEndpoint }>(`/v1/webhooks/endpoints/${id}`).then((r) => r.data.data),
  updateEndpoint: (id: string, payload: UpdateWebhookEndpointPayload) =>
    http.patch<{ data: WebhookEndpoint }>(`/v1/webhooks/endpoints/${id}`, payload).then((r) => r.data.data),
  removeEndpoint: (id: string) =>
    http.delete<{ data: { success: true } }>(`/v1/webhooks/endpoints/${id}`).then((r) => r.data.data),
  testEndpoint: (id: string) =>
    http
      .post<{ data: { deliveryId: string; eventId: string; status: string } }>(`/v1/webhooks/endpoints/${id}/test`)
      .then((r) => r.data.data),
  rotateSecret: (id: string) =>
    http.post<{ data: WebhookEndpointSecret }>(`/v1/webhooks/endpoints/${id}/rotate-secret`).then((r) => r.data.data),
  listDeliveries: (params?: QueryParams) =>
    http.get<WebhookDeliveryListResponse>('/v1/webhooks/deliveries', { params }).then((r) => r.data),
  getDelivery: (id: string) =>
    http.get<{ data: WebhookDeliveryDetail }>(`/v1/webhooks/deliveries/${id}`).then((r) => r.data.data),
  retryDelivery: (id: string) =>
    http.post<{ data: WebhookDelivery }>(`/v1/webhooks/deliveries/${id}/retry`).then((r) => r.data.data),
  events: () => http.get<{ data: WebhookEventsResponse }>('/v1/webhooks/events').then((r) => r.data.data),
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
