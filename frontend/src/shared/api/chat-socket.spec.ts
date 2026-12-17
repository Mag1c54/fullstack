import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, setSession } from '@/entities/session/model'
import type { ChatMessage, ChatSendAck } from '@/shared/types/api'
import { createChatSocket, sendChatMessage } from './chat-socket'

const ioMock = vi.hoisted(() => vi.fn())
const refreshMock = vi.hoisted(() => vi.fn())

vi.mock('socket.io-client', () => ({ io: ioMock }))
vi.mock('@/shared/api/http', () => ({ refreshAccessToken: refreshMock }))

type Handler = (...args: unknown[]) => void

interface FakeSocket {
  connected: boolean
  disconnected: boolean
  connect: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
  emit: ReturnType<typeof vi.fn>
  on: ReturnType<typeof vi.fn>
  off: ReturnType<typeof vi.fn>
}

let fakeSocket: FakeSocket
let handlers: Map<string, Set<Handler>>
let capturedOptions: Record<string, unknown> | undefined

function setupSocket() {
  handlers = new Map()
  capturedOptions = undefined
  fakeSocket = {
    connected: false,
    disconnected: true,
    connect: vi.fn(),
    disconnect: vi.fn(),
    emit: vi.fn(),
    on: vi.fn((event: string, handler: Handler) => {
      const set = handlers.get(event) ?? new Set<Handler>()
      set.add(handler)
      handlers.set(event, set)
      return fakeSocket
    }),
    off: vi.fn((event: string, handler: Handler) => {
      handlers.get(event)?.delete(handler)
      return fakeSocket
    }),
  }

  ioMock.mockImplementation((_url: unknown, options: unknown) => {
    capturedOptions = options as Record<string, unknown> | undefined
    return fakeSocket
  })

  createChatSocket()
  return fakeSocket
}

function fire(event: string, ...args: unknown[]) {
  for (const handler of handlers.get(event) ?? []) {
    handler(...args)
  }
}

const user = {
  id: 2,
  name: 'Regular User',
  email: 'user@example.com',
  role: 'user' as const,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const chatMessage: ChatMessage = {
  id: 1,
  content: 'Hello',
  authorId: user.id,
  author: user,
  createdAt: '2026-01-01T10:00:00.000Z',
}

describe('chat socket helper', () => {
  beforeEach(() => {
    clearSession()
    localStorage.clear()
    setSession({ user, accessToken: 'access-1', refreshToken: 'refresh-1' })
    ioMock.mockReset()
    refreshMock.mockReset()
  })

  afterEach(() => {
    clearSession()
    vi.useRealTimers()
  })

  it('connects to the /chat namespace and reads the current access token for each handshake', () => {
    setupSocket()

    expect(ioMock).toHaveBeenCalledWith(
      '/chat',
      expect.objectContaining({ path: '/socket.io', auth: expect.any(Function) }),
    )
    const auth = capturedOptions?.auth as (callback: (data: Record<string, unknown>) => void) => void
    let handshake: Record<string, unknown> | undefined
    auth((data) => {
      handshake = data
    })
    expect(handshake).toEqual({ token: 'access-1' })

    setSession({ user, accessToken: 'access-2', refreshToken: 'refresh-2' })
    auth((data) => {
      handshake = data
    })
    expect(handshake).toEqual({ token: 'access-2' })
  })

  it('refreshes the session once and reconnects after the server closes the socket', async () => {
    setupSocket()
    refreshMock.mockResolvedValue('fresh-access')

    fire('disconnect', 'io server disconnect')
    await vi.waitFor(() => expect(fakeSocket.connect).toHaveBeenCalledTimes(1))
    expect(refreshMock).toHaveBeenCalledTimes(1)

    fire('disconnect', 'io server disconnect')
    await Promise.resolve()
    expect(refreshMock).toHaveBeenCalledTimes(1)

    fire('connect')
    fire('disconnect', 'io server disconnect')
    await vi.waitFor(() => expect(refreshMock).toHaveBeenCalledTimes(2))
  })

  it('refreshes on an expired-token handshake error but not on other connection errors', async () => {
    setupSocket()
    refreshMock.mockResolvedValue('fresh-access')

    fire('connect_error', new Error('The user no longer has access'))
    await Promise.resolve()
    expect(refreshMock).not.toHaveBeenCalled()

    fire('connect_error', new Error('The access token is invalid or has expired'))
    await vi.waitFor(() => expect(refreshMock).toHaveBeenCalledTimes(1))
  })

  it('does not reconnect when the refresh token is rejected', async () => {
    setupSocket()
    refreshMock.mockResolvedValue(null)

    fire('disconnect', 'io server disconnect')
    await vi.waitFor(() => expect(refreshMock).toHaveBeenCalledTimes(1))
    expect(fakeSocket.connect).not.toHaveBeenCalled()
  })

  it('resolves the server acknowledgement for a sent message', async () => {
    setupSocket()
    const promise = sendChatMessage(fakeSocket as never, 'Hello')
    expect(fakeSocket.emit).toHaveBeenCalledWith('message:send', { content: 'Hello' }, expect.any(Function))

    const ack = fakeSocket.emit.mock.calls[0]?.[2] as (response: ChatSendAck) => void
    ack({ ok: true, data: chatMessage })

    await expect(promise).resolves.toEqual({ ok: true, data: chatMessage })
  })

  it('resolves an error when the server never acknowledges a message', async () => {
    vi.useFakeTimers()
    setupSocket()

    const promise = sendChatMessage(fakeSocket as never, 'Hello', 1000)
    await vi.advanceTimersByTimeAsync(1000)

    await expect(promise).resolves.toEqual({ ok: false, error: 'The server did not respond in time' })
  })
})
