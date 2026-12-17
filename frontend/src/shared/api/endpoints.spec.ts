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
  employeesApi,
  ordersApi,
  productsApi,
  systemApi,
  tasksApi,
  usersApi,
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
})
