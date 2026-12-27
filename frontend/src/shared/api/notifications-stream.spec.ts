import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, setSession } from '@/entities/session/model'
import type { User } from '@/shared/types'
import { refreshAccessToken } from './http'
import {
  connectNotificationStream,
  createSseParser,
  NotificationStreamError,
  resolveNotificationStreamUrl,
} from './notifications-stream'
import type { SseMessage } from './notifications-stream'

vi.mock('./http', () => ({
  refreshAccessToken: vi.fn(),
}))

const mockedRefresh = vi.mocked(refreshAccessToken)

const user: User = {
  id: 1,
  name: 'Test User',
  email: 'user@example.com',
  role: 'user',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

describe('connectNotificationStream', () => {
  beforeEach(() => {
    clearSession()
    mockedRefresh.mockReset()
  })

  it('refreshes the token on 401 and parses streamed events', async () => {
    setSession({ user, accessToken: 'old-access', refreshToken: 'refresh' })
    mockedRefresh.mockResolvedValue('new-access')

    const calls: Array<{ authorization: string | null }> = []
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers)
      calls.push({ authorization: headers.get('Authorization') })
      if (calls.length === 1) {
        return new Response(null, { status: 401 })
      }
      return new Response('event: notification\ndata: {"id":"n1","unreadCount":2}\n\n', {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      })
    })

    const onOpen = vi.fn()
    const onEvent = vi.fn()
    await connectNotificationStream({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      onOpen,
      onEvent,
    })

    expect(calls).toEqual([{ authorization: 'Bearer old-access' }, { authorization: 'Bearer new-access' }])
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onEvent).toHaveBeenCalledWith({
      event: 'notification',
      data: { id: 'n1', unreadCount: 2 },
    })
  })

  it('clears the session and throws a 401 error when the retried stream is still unauthorized', async () => {
    setSession({ user, accessToken: 'old-access', refreshToken: 'refresh' })
    mockedRefresh.mockResolvedValue('new-access')

    const fetchImpl = vi.fn(async () => new Response(null, { status: 401 }))

    const error = await connectNotificationStream({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      onEvent: vi.fn(),
    }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(NotificationStreamError)
    expect((error as NotificationStreamError).status).toBe(401)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(localStorage.getItem('accessToken')).toBeNull()
    expect(localStorage.getItem('refreshToken')).toBeNull()
  })
})

describe('createSseParser', () => {
  it('parses complete frames with event and data fields', () => {
    const messages: SseMessage[] = []
    const parser = createSseParser((message) => messages.push(message))

    parser.push('event: notification\ndata: {"id":"n1"}\n\n')

    expect(messages).toEqual([{ event: 'notification', data: '{"id":"n1"}' }])
  })

  it('handles chunks split in the middle of a frame and CRLF delimiters', () => {
    const messages: SseMessage[] = []
    const parser = createSseParser((message) => messages.push(message))

    parser.push('event: read\r\ndata: {"id":"n1",')
    expect(messages).toEqual([])
    parser.push('"readAt":"2026-01-01T00:00:00.000Z"}\r\n\r\n')

    expect(messages).toEqual([{ event: 'read', data: '{"id":"n1","readAt":"2026-01-01T00:00:00.000Z"}' }])
  })

  it('joins multi-line data fields and ignores comments', () => {
    const messages: SseMessage[] = []
    const parser = createSseParser((message) => messages.push(message))

    parser.push(': keep-alive\n\nevent: notification\ndata: line1\ndata: line2\n\n')

    expect(messages).toEqual([{ event: 'notification', data: 'line1\nline2' }])
  })

  it('defaults the event name to message and flushes trailing frames', () => {
    const messages: SseMessage[] = []
    const parser = createSseParser((message) => messages.push(message))

    parser.push('data: tail')
    expect(messages).toEqual([])
    parser.flush()

    expect(messages).toEqual([{ event: 'message', data: 'tail' }])
  })

  it('keeps multiple frames from a single chunk', () => {
    const onMessage = vi.fn()
    const parser = createSseParser(onMessage)

    parser.push('event: heartbeat\ndata: {}\n\nevent: notification\ndata: {"id":"n2"}\n\n')

    expect(onMessage).toHaveBeenCalledTimes(2)
    expect(onMessage).toHaveBeenNthCalledWith(1, { event: 'heartbeat', data: '{}' })
    expect(onMessage).toHaveBeenNthCalledWith(2, { event: 'notification', data: '{"id":"n2"}' })
  })
})

describe('resolveNotificationStreamUrl', () => {
  it('builds the stream URL from the configured API base', () => {
    expect(resolveNotificationStreamUrl()).toMatch(/\/v1\/notifications\/stream$/)
  })
})
