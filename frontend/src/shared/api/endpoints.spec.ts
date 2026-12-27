import { AxiosHeaders } from 'axios'
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios'
import { beforeEach, describe, expect, it } from 'vitest'
import type { AuthResponse, User } from '@/shared/types'
import type { ChatMessage, Department, Employee, Order, Product, ProductV2, Task } from '@/shared/types/api'
import {
  auditApi,
  authApi,
  chatApi,
  departmentsApi,
  emailApi,
  employeesApi,
  mfaApi,
  notificationsApi,
  oauthApi,
  ordersApi,
  otpApi,
  parseContentDispositionFileName,
  paymentsApi,
  productsApi,
  reportsApi,
  smsApi,
  systemApi,
  tasksApi,
  usersApi,
  webhooksApi,
} from './endpoints'
import { http, rawHttp } from './http'

const user: User = {
  id: 1,
  name: 'Admin User',
  email: 'admin@example.com',
  role: 'admin',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const product: Product = {
  id: 10,
  sku: 'SKU-10',
  name: 'Product',
  description: null,
  price: 25,
  stock: 3,
  category: 'books',
  rating: 4.5,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const productV2: ProductV2 = {
  ...product,
  inStock: true,
  priceFormatted: '$25.00',
  categoryLabel: 'Books',
}

const meta = {
  page: 1,
  limit: 10,
  total: 1,
  totalPages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
}

const authResponse: AuthResponse = {
  accessToken: 'access',
  refreshToken: 'refresh',
  tokenType: 'bearer',
  expiresIn: 3600,
  refreshExpiresIn: 604800,
  user,
}

const department: Department = {
  id: 3,
  name: 'Engineering',
  description: null,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const employee: Employee = {
  id: 4,
  name: 'Jane Doe',
  email: 'jane@example.com',
  position: 'Engineer',
  salary: 5000,
  status: 'active',
  imageKey: null,
  departmentId: 3,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const task: Task = {
  id: 5,
  title: 'Ship feature',
  description: null,
  status: 'todo',
  assignedEmployeeId: 4,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const order: Order = {
  id: 6,
  orderNumber: 'ORD-6',
  status: 'pending',
  total: 50,
  shippingAddress: 'Some street',
  notes: null,
  userId: 1,
  items: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const chatMessage: ChatMessage = {
  id: 7,
  content: 'Hello team',
  authorId: 1,
  author: user,
  createdAt: '2026-01-01T10:00:00.000Z',
}

let calls: InternalAxiosRequestConfig[] = []
let responder: (config: InternalAxiosRequestConfig) => unknown = () => ({})

function body(config: InternalAxiosRequestConfig): unknown {
  if (typeof config.data !== 'string') return config.data
  try {
    return JSON.parse(config.data)
  } catch {
    return config.data
  }
}

describe('API endpoints contract', () => {
  beforeEach(() => {
    calls = []
    responder = () => ({})
    const adapter: AxiosAdapter = async (config) => {
      calls.push(config)
      return {
        data: responder(config),
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
      }
    }
    http.defaults.adapter = adapter
    rawHttp.defaults.adapter = adapter
  })

  it('calls auth endpoints and returns unwrapped payloads', async () => {
    responder = (config) => {
      if (config.url === '/v1/auth/refresh') return authResponse
      if (config.url === '/v1/auth/me') return { data: user }
      return authResponse
    }

    await expect(authApi.login({ email: user.email, password: 'secret' })).resolves.toEqual(authResponse)
    expect(calls[0]).toMatchObject({
      method: 'post',
      url: '/v1/auth/login',
      data: JSON.stringify({ email: user.email, password: 'secret' }),
    })

    await expect(authApi.refresh('refresh')).resolves.toEqual(authResponse)
    expect(calls[1]).toMatchObject({ method: 'post', url: '/v1/auth/refresh' })

    await expect(authApi.me()).resolves.toEqual(user)
    expect(calls[2]).toMatchObject({ method: 'get', url: '/v1/auth/me' })
  })

  it('uses the generic { data } wrapper for users', async () => {
    responder = (config) => (config.method === 'get' ? { data: user } : { data: user })

    await expect(usersApi.get(1)).resolves.toEqual(user)
    expect(calls[0]).toMatchObject({ method: 'get', url: '/v1/users/1' })

    await expect(usersApi.updateMe({ name: 'New Name' })).resolves.toEqual(user)
    expect(calls[1]).toMatchObject({ method: 'patch', url: '/v1/users/me' })
    expect(body(calls[1])).toEqual({ name: 'New Name' })
  })

  it('handles v1 and v2 products response shapes', async () => {
    responder = (config) => {
      if (config.url === '/v1/products') return { data: [product], meta }
      if (config.url === '/v1/products/10') return { data: product }
      if (config.url === '/v2/products') return { items: [productV2], pagination: meta }
      if (config.url === '/v2/products/10') return { item: productV2 }
      return {}
    }

    await expect(productsApi.listV1()).resolves.toEqual({ data: [product], meta })
    await expect(productsApi.getV1(10)).resolves.toEqual(product)
    await expect(productsApi.listV2()).resolves.toEqual({ items: [productV2], pagination: meta })
    await expect(productsApi.getV2(10)).resolves.toEqual(productV2)
  })

  it('uses the { data } wrapper for orders', async () => {
    responder = () => ({ data: order })

    await expect(
      ordersApi.create({ shippingAddress: 'Some street', items: [{ productId: 10, quantity: 1 }] }),
    ).resolves.toEqual(order)
    await expect(ordersApi.cancel(6)).resolves.toEqual(order)
    expect(calls[0]).toMatchObject({ method: 'post', url: '/v1/orders' })
    expect(calls[1]).toMatchObject({ method: 'delete', url: '/v1/orders/6' })
  })

  it('handles raw department objects and { items, meta } lists', async () => {
    responder = (config) => {
      if (config.method === 'get' && config.url === '/v1/departments') return { items: [department], meta }
      return department
    }

    await expect(departmentsApi.list()).resolves.toEqual({ items: [department], meta })
    await expect(departmentsApi.get(3)).resolves.toEqual(department)
    await expect(departmentsApi.create({ name: 'Engineering' })).resolves.toEqual(department)
    expect(calls[1]).toMatchObject({ method: 'get', url: '/v1/departments/3' })
    expect(calls[2]).toMatchObject({ method: 'post', url: '/v1/departments' })
  })

  it('uploads employee images as multipart with the image field', async () => {
    const file = new File(['fake-image'], 'avatar.png', { type: 'image/png' })
    const image = { key: 'employees/4/avatar.png', url: 'https://cdn.example.com/avatar.png' }
    responder = () => ({ employee, image })

    await expect(employeesApi.uploadImage(4, file)).resolves.toEqual({ employee, image })

    const call = calls[0]
    expect(call).toMatchObject({ method: 'post', url: '/v1/employees/4/image' })
    expect(call?.headers?.['Content-Type']).toBe('multipart/form-data')
    const formData = call?.data
    expect(formData).toBeInstanceOf(FormData)
    expect((formData as FormData).get('image')).toBe(file)
  })

  it('handles raw task objects and list shape', async () => {
    responder = (config) => (config.url === '/v1/tasks' ? { items: [task], meta } : task)

    await expect(tasksApi.list()).resolves.toEqual({ items: [task], meta })
    await expect(tasksApi.get(5)).resolves.toEqual(task)
    await expect(tasksApi.remove(5)).resolves.toEqual(task)
    expect(calls[1]).toMatchObject({ method: 'get', url: '/v1/tasks/5' })
    expect(calls[2]).toMatchObject({ method: 'delete', url: '/v1/tasks/5' })
  })

  it('uses the { data, meta } shape for audit logs', async () => {
    const log = {
      id: 1,
      action: 'user.created',
      actorId: 1,
      entityType: 'user',
      entityId: '1',
      requestId: 'req-1',
      metadata: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    }
    responder = () => ({ data: [log], meta })

    await expect(auditApi.list({ page: 1 })).resolves.toEqual({ data: [log], meta })
    expect(calls[0]).toMatchObject({ method: 'get', url: '/v1/audit-logs' })
  })

  it('uses the { data, meta } shape for chat history and { data } for sending', async () => {
    responder = (config) => {
      if (config.method === 'get') return { data: [chatMessage], meta }
      return { data: chatMessage }
    }

    await expect(chatApi.list({ page: 1, limit: 100 })).resolves.toEqual({ data: [chatMessage], meta })
    expect(calls[0]).toMatchObject({
      method: 'get',
      url: '/v1/chat/messages',
      params: { page: 1, limit: 100 },
    })

    await expect(chatApi.send('Hello team')).resolves.toEqual(chatMessage)
    expect(calls[1]).toMatchObject({ method: 'post', url: '/v1/chat/messages' })
    expect(body(calls[1])).toEqual({ content: 'Hello team' })
  })

  it('uses version-neutral base URLs for system endpoints', async () => {
    responder = (config) => ({ ok: true, url: config.url })

    await expect(systemApi.info()).resolves.toEqual({ ok: true, url: '/' })
    await expect(systemApi.health()).resolves.toEqual({ ok: true, url: '/health' })
    await expect(systemApi.healthRedis()).resolves.toEqual({ ok: true, url: '/v1/health/redis' })

    expect(calls[0]).toMatchObject({ method: 'get', url: '/', baseURL: '' })
    expect(calls[1]).toMatchObject({ method: 'get', url: '/health', baseURL: '' })
    expect(calls[2]).toMatchObject({ method: 'get', url: '/v1/health/redis' })
  })

  it('calls OTP, MFA and OAuth endpoints', async () => {
    responder = (config) => {
      if (config.url === '/v1/auth/otp/request') return { message: 'sent', devCode: '123456' }
      if (config.url === '/v1/auth/otp/verify') return authResponse
      if (config.url === '/v1/auth/mfa/status') return { data: { enabled: false } }
      if (config.url === '/v1/auth/mfa/setup')
        return { data: { secret: 'S', otpauthUrl: 'otpauth://x', qrCodeDataUrl: 'data:image/png;base64,AA' } }
      if (config.url === '/v1/auth/mfa/enable') return { data: { enabled: true, backupCodes: ['a', 'b'] } }
      if (config.url === '/v1/auth/mfa/verify') return authResponse
      if (config.url === '/v1/auth/oauth/providers') return { data: [{ provider: 'google', enabled: false }] }
      if (config.url === '/v1/auth/oauth/accounts') return { data: [] }
      if (config.url === '/v1/auth/oauth/google/exchange') return authResponse
      return { data: { success: true } }
    }

    await expect(otpApi.request({ channel: 'email', purpose: 'login', email: user.email })).resolves.toEqual({
      message: 'sent',
      devCode: '123456',
    })
    await expect(
      otpApi.verify({ channel: 'email', purpose: 'login', email: user.email, code: '123456' }),
    ).resolves.toEqual(authResponse)
    await expect(mfaApi.status()).resolves.toEqual({ enabled: false })
    await expect(mfaApi.setup()).resolves.toMatchObject({ secret: 'S' })
    await expect(mfaApi.enable('123456')).resolves.toEqual({ enabled: true, backupCodes: ['a', 'b'] })
    await expect(mfaApi.verify({ challengeToken: 'c', code: '123456' })).resolves.toEqual(authResponse)
    await expect(oauthApi.providers()).resolves.toEqual([{ provider: 'google', enabled: false }])
    await expect(oauthApi.accounts()).resolves.toEqual([])
    await expect(oauthApi.exchange('google', 'code-1')).resolves.toEqual(authResponse)
    await expect(oauthApi.unlink('google')).resolves.toEqual({ success: true })

    expect(calls[0]).toMatchObject({ method: 'post', url: '/v1/auth/otp/request' })
    expect(calls[8]).toMatchObject({ method: 'post', url: '/v1/auth/oauth/google/exchange' })
    expect(body(calls[8])).toEqual({ code: 'code-1' })
    expect(calls[9]).toMatchObject({ method: 'delete', url: '/v1/auth/oauth/accounts/google' })
    expect(oauthApi.startUrl('yandex')).toMatch(/\/v1\/auth\/oauth\/yandex\/start$/)
  })

  it('handles forgot-password, MFA challenges and OAuth link start', async () => {
    responder = (config) => {
      if (config.url === '/v1/auth/forgot-password') {
        return { message: 'If the account exists, a reset code has been generated.', devCode: '111222' }
      }
      if (config.url === '/v1/auth/reset-password') return { success: true }
      if (config.url === '/v1/auth/otp/verify') {
        return { mfaRequired: true, challengeToken: 'otp-challenge' }
      }
      if (config.url === '/v1/auth/oauth/google/exchange') {
        return { mfaRequired: true, challengeToken: 'oauth-challenge' }
      }
      if (config.url === '/v1/auth/oauth/google/link') {
        return { data: { url: 'https://accounts.google.com/o/oauth2/v2/auth?state=s1' } }
      }
      return {}
    }

    await expect(authApi.forgotPassword({ email: user.email })).resolves.toEqual({
      message: 'If the account exists, a reset code has been generated.',
      devCode: '111222',
    })
    await expect(
      authApi.resetPassword({ email: user.email, code: '111222', newPassword: 'NewStrongPass1' }),
    ).resolves.toEqual({ success: true })
    await expect(
      otpApi.verify({ channel: 'email', purpose: 'login', email: user.email, code: '123456' }),
    ).resolves.toEqual({ mfaRequired: true, challengeToken: 'otp-challenge' })
    await expect(oauthApi.exchange('google', 'code-1')).resolves.toEqual({
      mfaRequired: true,
      challengeToken: 'oauth-challenge',
    })
    await expect(oauthApi.link('google')).resolves.toBe('https://accounts.google.com/o/oauth2/v2/auth?state=s1')

    expect(calls[0]).toMatchObject({ method: 'post', url: '/v1/auth/forgot-password' })
    expect(calls[1]).toMatchObject({ method: 'post', url: '/v1/auth/reset-password' })
    expect(calls[4]).toMatchObject({ method: 'post', url: '/v1/auth/oauth/google/link' })
  })

  it('parses Content-Disposition file names including RFC 5987 encoding', () => {
    expect(parseContentDispositionFileName('attachment; filename="orders.xlsx"')).toBe('orders.xlsx')
    expect(
      parseContentDispositionFileName(
        `attachment; filename="report.xlsx"; filename*=UTF-8''%D0%BE%D1%82%D1%87%D1%91%D1%82.xlsx`,
      ),
    ).toBe('отчёт.xlsx')
    expect(parseContentDispositionFileName('attachment; filename=plain.csv')).toBe('plain.csv')
    expect(parseContentDispositionFileName(undefined)).toBeNull()
  })

  it('unwraps notifications and preferences', async () => {
    const notification = {
      id: 'n1',
      userId: 1,
      type: 'order.paid',
      title: 'Paid',
      body: 'Order paid',
      data: null,
      readAt: null,
      dedupeKey: 'k',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    responder = (config) => {
      if (config.url === '/v1/notifications') return { data: [notification], meta }
      if (config.url === '/v1/notifications/unread-count') return { data: { count: 3 } }
      if (config.url === '/v1/notifications/preferences')
        return { data: [{ type: 'order.paid', channel: 'in_app', enabled: true }] }
      if (config.url === '/v1/notifications/read-all') return { data: { updated: 2 } }
      return { data: notification }
    }

    await expect(notificationsApi.list({ page: 1, unreadOnly: true })).resolves.toEqual({
      data: [notification],
      meta,
    })
    await expect(notificationsApi.unreadCount()).resolves.toBe(3)
    await expect(notificationsApi.preferences()).resolves.toEqual([
      { type: 'order.paid', channel: 'in_app', enabled: true },
    ])
    await expect(notificationsApi.markAllRead()).resolves.toEqual({ updated: 2 })
    await expect(notificationsApi.markRead('n1')).resolves.toEqual(notification)
    expect(calls[0]).toMatchObject({
      method: 'get',
      url: '/v1/notifications',
      params: { page: 1, unreadOnly: true },
    })
    expect(calls[4]).toMatchObject({ method: 'patch', url: '/v1/notifications/n1/read' })
  })

  it('calls email and SMS campaign endpoints', async () => {
    const campaign = { id: 'c1', name: 'Campaign', templateCode: 'tpl', status: 'draft' }
    responder = (config) => {
      if (config.url === '/v1/email/campaigns') return { data: [campaign], meta }
      if (config.url === '/v1/email/campaigns/c1/send') return { data: { ...campaign, status: 'sending' } }
      if (config.url === '/v1/email/campaigns/c1/deliveries') return { data: [], meta }
      if (config.url === '/v1/sms/campaigns/c1/send') return { data: { ...campaign, status: 'sending' } }
      if (config.url === '/v1/sms/opt-outs') return { data: [], meta }
      return { data: campaign }
    }

    await expect(emailApi.listCampaigns({ page: 1 })).resolves.toEqual({ data: [campaign], meta })
    await expect(emailApi.sendCampaign('c1')).resolves.toMatchObject({ status: 'sending' })
    await expect(emailApi.deliveries('c1', { page: 1 })).resolves.toEqual({ data: [], meta })
    await expect(emailApi.testCampaign('c1', 'test@example.com')).resolves.toEqual(campaign)
    await expect(smsApi.sendCampaign('c1')).resolves.toMatchObject({ status: 'sending' })
    await expect(smsApi.listOptOuts()).resolves.toEqual({ data: [], meta })
    await expect(smsApi.testCampaign('c1', '+79991234567')).resolves.toEqual(campaign)

    expect(calls[3]).toMatchObject({ method: 'post', url: '/v1/email/campaigns/c1/test' })
    expect(body(calls[3])).toEqual({ email: 'test@example.com' })
    expect(calls[6]).toMatchObject({ method: 'post', url: '/v1/sms/campaigns/c1/test' })
    expect(body(calls[6])).toEqual({ phone: '+79991234567' })
  })

  it('sends Idempotency-Key headers for payments and unwraps refunds', async () => {
    const payment = {
      id: 'p1',
      orderId: 6,
      userId: 1,
      provider: 'mock',
      providerPaymentId: 'mock-1',
      amountMinor: 5000,
      currency: 'RUB',
      status: 'pending',
      idempotencyKey: 'key-1',
      confirmationUrl: null,
      description: null,
      paidAt: null,
      metadata: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    const refund = {
      id: 'r1',
      paymentId: 'p1',
      providerRefundId: null,
      amountMinor: 5000,
      currency: 'RUB',
      status: 'pending',
      reason: null,
      idempotencyKey: 'key-2',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    responder = (config) => {
      if (config.url === '/v1/payments') return { data: payment }
      if (config.url === '/v1/payments/p1') return { data: payment }
      if (config.url === '/v1/payments/p1/refund') return { data: refund }
      return { data: { ...payment, status: 'succeeded' } }
    }

    await expect(paymentsApi.create({ orderId: 6 }, 'key-1')).resolves.toEqual(payment)
    await expect(paymentsApi.get('p1')).resolves.toEqual(payment)
    await expect(paymentsApi.refund('p1', { amountMinor: 5000 }, 'key-2')).resolves.toEqual(refund)
    await expect(paymentsApi.confirmMock('p1')).resolves.toMatchObject({ status: 'succeeded' })

    expect(calls[0]).toMatchObject({ method: 'post', url: '/v1/payments' })
    expect(calls[0]?.headers?.['Idempotency-Key']).toBe('key-1')
    expect(calls[2]?.headers?.['Idempotency-Key']).toBe('key-2')
    expect(calls[3]).toMatchObject({ method: 'post', url: '/v1/payments/p1/mock/confirm' })
  })

  it('calls report jobs, schedules and download endpoints', async () => {
    const job = {
      id: 'j1',
      userId: 1,
      type: 'orders',
      format: 'xlsx',
      params: {},
      status: 'completed',
      progress: 100,
      fileKey: 'reports/j1.xlsx',
      fileName: 'orders.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      sizeBytes: 100,
      error: null,
      attempts: 1,
      startedAt: null,
      completedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    const schedule = {
      id: 's1',
      userId: 1,
      type: 'orders',
      format: 'xlsx',
      cron: '0 9 * * 1',
      params: {},
      recipients: [],
      enabled: true,
      nextRunAt: null,
      lastRunAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    responder = (config) => {
      if (config.url === '/v1/reports/jobs' && config.method === 'get') return { data: [job], meta }
      if (config.url === '/v1/reports/jobs' && config.method === 'post') return { data: job }
      if (config.url === '/v1/reports/jobs/j1') return { data: job }
      if (config.url === '/v1/reports/jobs/j1/download') return new Blob(['xlsx'])
      if (config.url === '/v1/reports/schedules' && config.method === 'get') return { data: [schedule], meta }
      return { data: schedule }
    }

    await expect(reportsApi.listJobs({ page: 1 })).resolves.toEqual({ data: [job], meta })
    await expect(reportsApi.createJob({ type: 'orders', format: 'xlsx' })).resolves.toEqual(job)
    await expect(reportsApi.getJob('j1')).resolves.toEqual(job)
    const downloaded = await reportsApi.downloadJob('j1')
    expect(downloaded.blob).toBeInstanceOf(Blob)
    await expect(reportsApi.listSchedules()).resolves.toEqual({ data: [schedule], meta })
    await expect(reportsApi.createSchedule({ type: 'orders', format: 'xlsx', cron: '0 9 * * 1' })).resolves.toEqual(
      schedule,
    )
    await expect(reportsApi.updateSchedule('s1', { enabled: false })).resolves.toEqual(schedule)
    await expect(reportsApi.removeSchedule('s1')).resolves.toEqual(schedule)

    expect(calls[3]).toMatchObject({
      method: 'get',
      url: '/v1/reports/jobs/j1/download',
      responseType: 'blob',
    })
    expect(calls[5]).toMatchObject({ method: 'post', url: '/v1/reports/schedules' })
    expect(calls[6]).toMatchObject({ method: 'patch', url: '/v1/reports/schedules/s1' })
  })

  it('calls webhook endpoints, deliveries and events', async () => {
    const endpoint = {
      id: 'e1',
      url: 'https://example.com/hook',
      description: null,
      events: ['order.paid.v1'],
      isActive: true,
      createdBy: 1,
      previousSecretExpiresAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    const delivery = {
      id: 'd1',
      endpointId: 'e1',
      eventId: 'ev1',
      eventType: 'order.paid.v1',
      payload: {},
      status: 'pending',
      attempts: 0,
      lastStatusCode: null,
      lastError: null,
      lastResponseSnippet: null,
      nextAttemptAt: null,
      deliveredAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    responder = (config) => {
      if (config.url === '/v1/webhooks/endpoints' && config.method === 'get') return { data: [endpoint], meta }
      if (config.url === '/v1/webhooks/endpoints' && config.method === 'post')
        return { data: { ...endpoint, secret: 'whsec_1' } }
      if (config.url === '/v1/webhooks/endpoints/e1') return { data: endpoint }
      if (config.url === '/v1/webhooks/endpoints/e1/test')
        return { data: { deliveryId: 'd1', eventId: 'ev1', status: 'pending' } }
      if (config.url === '/v1/webhooks/endpoints/e1/rotate-secret')
        return { data: { id: 'e1', secret: 'whsec_2', previousSecretExpiresAt: '2026-01-02T00:00:00.000Z' } }
      if (config.url === '/v1/webhooks/deliveries') return { data: [delivery], meta }
      if (config.url === '/v1/webhooks/deliveries/d1') return { data: { ...delivery, attemptHistory: [] } }
      if (config.url === '/v1/webhooks/deliveries/d1/retry') return { data: delivery }
      if (config.url === '/v1/webhooks/events') return { data: { catalog: ['order.paid.v1'], recent: [] } }
      return { data: endpoint }
    }

    await expect(webhooksApi.listEndpoints()).resolves.toEqual({ data: [endpoint], meta })
    await expect(webhooksApi.createEndpoint({ url: endpoint.url, events: endpoint.events })).resolves.toMatchObject({
      secret: 'whsec_1',
    })
    await expect(webhooksApi.getEndpoint('e1')).resolves.toEqual(endpoint)
    await expect(webhooksApi.updateEndpoint('e1', { isActive: false })).resolves.toEqual(endpoint)
    await expect(webhooksApi.testEndpoint('e1')).resolves.toEqual({
      deliveryId: 'd1',
      eventId: 'ev1',
      status: 'pending',
    })
    await expect(webhooksApi.rotateSecret('e1')).resolves.toMatchObject({ secret: 'whsec_2' })
    await expect(webhooksApi.listDeliveries({ status: 'failed' })).resolves.toEqual({
      data: [delivery],
      meta,
    })
    await expect(webhooksApi.getDelivery('d1')).resolves.toMatchObject({ attemptHistory: [] })
    await expect(webhooksApi.retryDelivery('d1')).resolves.toEqual(delivery)
    await expect(webhooksApi.events()).resolves.toEqual({ catalog: ['order.paid.v1'], recent: [] })
    await expect(webhooksApi.removeEndpoint('e1')).resolves.toEqual(endpoint)

    expect(calls[4]).toMatchObject({ method: 'post', url: '/v1/webhooks/endpoints/e1/test' })
    expect(calls[5]).toMatchObject({ method: 'post', url: '/v1/webhooks/endpoints/e1/rotate-secret' })
    expect(calls[6]).toMatchObject({
      method: 'get',
      url: '/v1/webhooks/deliveries',
      params: { status: 'failed' },
    })
  })
})
