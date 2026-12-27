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
export interface ForgotPasswordResponse {
  message: string
  devCode?: string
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

// --- Auth: OTP / MFA / OAuth ---
export type OtpChannel = 'email' | 'sms'
export type OtpPurpose = 'login' | 'email_verify' | 'phone_verify'
export interface RequestOtpPayload {
  channel: OtpChannel
  purpose: OtpPurpose
  email?: string
  phone?: string
}
export interface VerifyOtpPayload extends RequestOtpPayload {
  code: string
}
export interface OtpRequestResponse {
  message: string
  devCode?: string
}
export interface MfaChallengeResponse {
  mfaRequired: true
  challengeToken: string
}
export type LoginResult = AuthResponse | MfaChallengeResponse
export type VerifyOtpResult = LoginResult | { verified: true; purpose: string }
export interface MfaStatus {
  enabled: boolean
}
export interface MfaSetupResponse {
  secret: string
  otpauthUrl: string
  qrCodeDataUrl: string
}
export interface MfaEnableResponse {
  enabled: true
  backupCodes: string[]
}
export interface VerifyMfaPayload {
  challengeToken: string
  code: string
}
export interface DisableMfaPayload {
  password?: string
  code: string
}
export type OAuthProvider = 'google' | 'yandex'
export interface OAuthProviderInfo {
  provider: OAuthProvider
  enabled: boolean
}
export interface OAuthAccount {
  provider: string
  email: string | null
  createdAt: string
}

// --- Notifications ---
export interface NotificationItem {
  id: string
  userId: number
  type: string
  title: string
  body: string
  data: Record<string, unknown> | null
  readAt: string | null
  dedupeKey: string
  createdAt: string
  updatedAt: string
}
export interface NotificationPreference {
  id?: string
  userId?: number
  type: string
  channel: string
  enabled: boolean
  createdAt?: string
  updatedAt?: string
}
export interface NotificationPreferenceInput {
  type: string
  channel: string
  enabled: boolean
}
export interface NotificationStreamPayload {
  id: string
  type: string
  title: string
  body: string
  data: Record<string, unknown> | null
  createdAt: string
  unreadCount: number
  userId?: number
}
export interface NotificationReadPayload {
  id: string
  readAt: string
}
export type NotificationListResponse = PaginatedResponse<NotificationItem>

// --- Email ---
export type EmailCampaignStatus = 'draft' | 'scheduled' | 'sending' | 'sent' | 'cancelled'
export type EmailDeliveryStatus = 'queued' | 'sent' | 'delivered' | 'bounced' | 'complained' | 'failed' | 'cancelled'
export type EmailSuppressionReason = 'unsubscribed' | 'hard_bounce' | 'complaint'
export interface EmailTemplate {
  id: string
  code: string
  name: string
  subject: string
  mjml: string | null
  html: string
  isActive: boolean
  createdAt: string
  updatedAt: string
}
export interface EmailCampaign {
  id: string
  name: string
  templateCode: string
  status: EmailCampaignStatus
  scheduledAt: string | null
  audienceFilter: { roles?: string[]; emails?: string[]; activeOnly?: boolean } | null
  createdBy: number | null
  stats: Record<string, number>
  createdAt: string
  updatedAt: string
}
export interface EmailDelivery {
  id: string
  campaignId: string | null
  recipientEmail: string
  userId: number | null
  providerMessageId: string | null
  status: EmailDeliveryStatus
  error: string | null
  attempts: number
  createdAt: string
  updatedAt: string
}
export interface EmailSuppression {
  id: string
  email: string
  reason: EmailSuppressionReason
  source: string | null
  createdAt: string
}
export interface CreateEmailTemplatePayload {
  code: string
  name: string
  subject: string
  mjml?: string
  html?: string
  isActive?: boolean
}
export type UpdateEmailTemplatePayload = Partial<CreateEmailTemplatePayload>
export interface CreateEmailCampaignPayload {
  name: string
  templateCode: string
  audienceFilter?: { roles?: string[]; emails?: string[]; activeOnly?: boolean }
  scheduledAt?: string
}
export type EmailTemplateListResponse = PaginatedResponse<EmailTemplate>
export type EmailCampaignListResponse = PaginatedResponse<EmailCampaign>
export type EmailDeliveryListResponse = PaginatedResponse<EmailDelivery>
export type EmailSuppressionListResponse = PaginatedResponse<EmailSuppression>

// --- SMS ---
export type SmsCampaignStatus = 'draft' | 'scheduled' | 'sending' | 'sent' | 'cancelled'
export type SmsMessageStatus = 'queued' | 'sent' | 'delivered' | 'failed' | 'cancelled'
export interface SmsTemplate {
  id: string
  code: string
  name: string
  text: string
  isActive: boolean
  createdAt: string
  updatedAt: string
}
export interface SmsCampaign {
  id: string
  name: string
  templateCode: string
  status: SmsCampaignStatus
  scheduledAt: string | null
  audienceFilter: { roles?: string[]; phones?: string[]; activeOnly?: boolean } | null
  createdBy: number | null
  stats: Record<string, number>
  createdAt: string
  updatedAt: string
}
export interface SmsMessage {
  id: string
  campaignId: string | null
  phone: string
  userId: number | null
  text: string
  segments: number
  dedupeKey: string | null
  providerMessageId: string | null
  status: SmsMessageStatus
  error: string | null
  attempts: number
  createdAt: string
  updatedAt: string
}
export interface SmsOptOut {
  id: string
  phone: string
  source: string | null
  createdAt: string
}
export interface CreateSmsTemplatePayload {
  code: string
  name: string
  text: string
  isActive?: boolean
}
export type UpdateSmsTemplatePayload = Partial<Omit<CreateSmsTemplatePayload, 'code'>>
export interface CreateSmsCampaignPayload {
  name: string
  templateCode: string
  audienceFilter?: { roles?: string[]; phones?: string[]; activeOnly?: boolean }
  scheduledAt?: string
}
export type SmsTemplateListResponse = PaginatedResponse<SmsTemplate>
export type SmsCampaignListResponse = PaginatedResponse<SmsCampaign>
export type SmsMessageListResponse = PaginatedResponse<SmsMessage>
export type SmsOptOutListResponse = PaginatedResponse<SmsOptOut>

// --- Payments ---
export type PaymentStatus =
  'pending' | 'waiting_for_capture' | 'succeeded' | 'canceled' | 'failed' | 'refunded' | 'partially_refunded'
export type PaymentRefundStatus = 'pending' | 'succeeded' | 'canceled' | 'failed'
export interface Payment {
  id: string
  orderId: number
  userId: number
  provider: string
  providerPaymentId: string | null
  amountMinor: number
  currency: string
  status: PaymentStatus
  idempotencyKey: string | null
  confirmationUrl: string | null
  description: string | null
  paidAt: string | null
  metadata: Record<string, unknown> | null
  createdAt: string
  updatedAt: string
}
export interface PaymentRefund {
  id: string
  paymentId: string
  providerRefundId: string | null
  amountMinor: number
  currency: string
  status: PaymentRefundStatus
  reason: string | null
  idempotencyKey: string | null
  createdAt: string
  updatedAt: string
}
export interface CreatePaymentPayload {
  orderId: number
}
export interface RefundPaymentPayload {
  amountMinor?: number
  reason?: string
}
export type PaymentListResponse = PaginatedResponse<Payment>

// --- Reports ---
export type ReportType = 'orders' | 'products' | 'payments' | 'audit' | 'employees' | 'tasks'
export type ReportFormat = 'pdf' | 'xlsx' | 'csv'
export type ReportJobStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'canceled'
export interface ReportJob {
  id: string
  userId: number
  type: ReportType
  format: ReportFormat
  params: Record<string, unknown>
  status: ReportJobStatus
  progress: number
  fileKey: string | null
  fileName: string | null
  mimeType: string | null
  sizeBytes: number | null
  error: string | null
  attempts: number
  startedAt: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
}
export interface ReportSchedule {
  id: string
  userId: number
  type: ReportType
  format: ReportFormat
  cron: string
  params: Record<string, unknown>
  recipients: string[]
  enabled: boolean
  nextRunAt: string | null
  lastRunAt: string | null
  createdAt: string
  updatedAt: string
}
export interface ReportParams {
  dateFrom?: string
  dateTo?: string
  status?: string
  category?: string
  action?: string
  role?: string
  userId?: number
  departmentId?: number
  assignedEmployeeId?: number
}
export interface CreateReportJobPayload {
  type: ReportType
  format: ReportFormat
  params?: ReportParams
}
export interface CreateReportSchedulePayload {
  type: ReportType
  format: ReportFormat
  cron: string
  params?: ReportParams
  recipients?: string[]
  enabled?: boolean
}
export interface UpdateReportSchedulePayload {
  type?: ReportType
  format?: ReportFormat
  cron?: string
  params?: ReportParams
  recipients?: string[]
  enabled?: boolean
}
export type ReportJobListResponse = PaginatedResponse<ReportJob>
export type ReportScheduleListResponse = PaginatedResponse<ReportSchedule>

// --- Webhooks ---
export type WebhookDeliveryStatus = 'pending' | 'success' | 'failed'
export interface WebhookEndpoint {
  id: string
  url: string
  description: string | null
  events: string[]
  isActive: boolean
  createdBy: number | null
  previousSecretExpiresAt: string | null
  createdAt: string
  updatedAt: string
}
export interface WebhookEndpointWithSecret extends WebhookEndpoint {
  secret: string
}
export interface WebhookEndpointSecret {
  id: string
  secret: string
  previousSecretExpiresAt: string
}
export interface WebhookDelivery {
  id: string
  endpointId: string
  eventId: string
  eventType: string
  payload: Record<string, unknown>
  status: WebhookDeliveryStatus
  attempts: number
  lastStatusCode: number | null
  lastError: string | null
  lastResponseSnippet: string | null
  nextAttemptAt: string | null
  deliveredAt: string | null
  generation?: number
  createdAt: string
  updatedAt: string
  endpoint?: WebhookEndpoint
}
export interface WebhookDeliveryAttempt {
  id: string
  deliveryId: string
  attemptNumber: number
  statusCode: number | null
  error: string | null
  durationMs: number
  responseSnippet: string | null
  createdAt: string
}
export interface WebhookDeliveryDetail extends WebhookDelivery {
  attemptHistory: WebhookDeliveryAttempt[]
}
export interface WebhookEventRecord {
  id: string
  type: string
  version: number
  source: string
  payload: Record<string, unknown>
  createdAt: string
}
export interface WebhookEventsResponse {
  catalog: string[]
  recent: WebhookEventRecord[]
}
export interface CreateWebhookEndpointPayload {
  url: string
  description?: string
  events: string[]
  isActive?: boolean
}
export interface UpdateWebhookEndpointPayload {
  url?: string
  description?: string
  events?: string[]
  isActive?: boolean
}
export type WebhookEndpointListResponse = PaginatedResponse<WebhookEndpoint>
export type WebhookDeliveryListResponse = PaginatedResponse<WebhookDelivery>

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
