import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { App as AntApp } from 'antd'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, setSession } from '@/entities/session/model'
import { createChatSocket, sendChatMessage } from '@/shared/api/chat-socket'
import { chatApi } from '@/shared/api/endpoints'
import type { ChatMessage, ChatPresenceEvent, ChatTypingEvent, ChatUser } from '@/shared/types/api'
import { ChatPage } from './index'

vi.mock('@/shared/api/endpoints', () => ({
  chatApi: {
    list: vi.fn(),
    send: vi.fn(),
  },
}))

vi.mock('@/shared/api/chat-socket', () => ({
  createChatSocket: vi.fn(),
  sendChatMessage: vi.fn(),
}))

type Handler = (...args: unknown[]) => void

interface FakeSocket {
  connected: boolean
  connect: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
  emit: ReturnType<typeof vi.fn>
  on: ReturnType<typeof vi.fn>
  off: ReturnType<typeof vi.fn>
}

const mockedList = vi.mocked(chatApi.list)
const mockedCreateSocket = vi.mocked(createChatSocket)
const mockedSendMessage = vi.mocked(sendChatMessage)

const meta = {
  page: 1,
  limit: 100,
  total: 1,
  totalPages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
}

const currentUser = {
  id: 2,
  name: 'Regular User',
  email: 'user@example.com',
  role: 'user' as const,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const otherUser = {
  id: 1,
  name: 'Admin User',
  email: 'admin@example.com',
  role: 'admin' as const,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const otherChatUser: ChatUser = {
  id: otherUser.id,
  name: otherUser.name,
  email: otherUser.email,
  role: otherUser.role,
}

const historyMessage: ChatMessage = {
  id: 1,
  content: 'Hello from history',
  authorId: otherUser.id,
  author: otherUser,
  createdAt: '2026-01-01T10:00:00.000Z',
}

const liveMessage: ChatMessage = {
  id: 2,
  content: 'Live update',
  authorId: otherUser.id,
  author: otherUser,
  createdAt: '2026-01-01T10:01:00.000Z',
}

let fakeSocket: FakeSocket
let handlers: Map<string, Set<Handler>>

function fire(event: string, ...args: unknown[]) {
  for (const handler of handlers.get(event) ?? []) {
    handler(...args)
  }
}

function setupFakeSocket() {
  handlers = new Map()
  fakeSocket = {
    connected: true,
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
  mockedCreateSocket.mockReturnValue(fakeSocket as unknown as ReturnType<typeof createChatSocket>)
}

function renderChatPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AntApp>
        <ChatPage />
      </AntApp>
    </QueryClientProvider>,
  )
}

describe('ChatPage', () => {
  beforeEach(() => {
    clearSession()
    localStorage.clear()
    mockedList.mockReset()
    mockedCreateSocket.mockReset()
    mockedSendMessage.mockReset()
    setSession({ user: currentUser, accessToken: 'access-1', refreshToken: 'refresh-1' })
    setupFakeSocket()
  })

  it('loads persisted history and renders live messages, presence and typing updates', async () => {
    mockedList.mockResolvedValue({ data: [historyMessage], meta })
    renderChatPage()

    expect(await screen.findByText('Hello from history')).toBeInTheDocument()
    expect(mockedList).toHaveBeenCalledWith({ page: 1, limit: 100 })

    act(() => {
      fire('connect')
      fire('presence:online', { data: [otherChatUser] } satisfies ChatPresenceEvent)
      fire('message:new', { data: liveMessage })
      fire('typing:update', {
        data: { user: otherChatUser, isTyping: true },
      } satisfies ChatTypingEvent)
    })

    expect(await screen.findByText('Live update')).toBeInTheDocument()
    expect(screen.getByText('Connected')).toBeInTheDocument()
    expect(screen.getByText('1 online')).toBeInTheDocument()
    expect(screen.getByText('Online: Admin User')).toBeInTheDocument()
    expect(screen.getByText('Admin User is typing...')).toBeInTheDocument()

    act(() => {
      fire('typing:update', {
        data: { user: otherChatUser, isTyping: false },
      } satisfies ChatTypingEvent)
    })
    await waitFor(() => expect(screen.queryByText('Admin User is typing...')).not.toBeInTheDocument())
  })

  it('sends a message over the socket, appends the acknowledged message and clears the input', async () => {
    mockedList.mockResolvedValue({ data: [], meta: { ...meta, total: 0 } })
    const sentMessage: ChatMessage = {
      id: 3,
      content: 'Hello socket',
      authorId: currentUser.id,
      author: currentUser,
      createdAt: '2026-01-01T10:02:00.000Z',
    }
    mockedSendMessage.mockResolvedValue({ ok: true, data: sentMessage })
    const user = userEvent.setup()
    renderChatPage()

    act(() => {
      fire('connect')
    })

    const input = screen.getByPlaceholderText('Type a message...')
    await user.type(input, 'Hello socket')
    expect(fakeSocket.emit).toHaveBeenCalledWith('typing', { isTyping: true })

    await user.click(screen.getByRole('button', { name: /send/i }))

    await waitFor(() => expect(mockedSendMessage).toHaveBeenCalledWith(fakeSocket, 'Hello socket'))
    expect(await screen.findByText('Hello socket')).toBeInTheDocument()
    expect(input).toHaveValue('')
    expect(fakeSocket.emit).toHaveBeenCalledWith('typing', { isTyping: false })
  })

  it('shows the socket ack error and keeps the draft when sending fails', async () => {
    mockedList.mockResolvedValue({ data: [], meta: { ...meta, total: 0 } })
    mockedSendMessage.mockResolvedValue({ ok: false, error: 'Message content is too long' })
    const user = userEvent.setup()
    renderChatPage()

    act(() => {
      fire('connect')
    })

    const input = screen.getByPlaceholderText('Type a message...')
    await user.type(input, 'Hello socket')
    await user.click(screen.getByRole('button', { name: /send/i }))

    expect(await screen.findByText('Message content is too long')).toBeInTheDocument()
    expect(input).toHaveValue('Hello socket')
  })

  it('deduplicates repeated live messages and clears typing users on disconnect', async () => {
    mockedList.mockResolvedValue({ data: [liveMessage], meta })
    renderChatPage()

    expect(await screen.findByText('Live update')).toBeInTheDocument()

    act(() => {
      fire('connect')
      fire('message:new', { data: liveMessage })
      fire('typing:update', {
        data: { user: otherChatUser, isTyping: true },
      } satisfies ChatTypingEvent)
    })

    expect(screen.getAllByText('Live update')).toHaveLength(1)
    expect(screen.getByText('Admin User is typing...')).toBeInTheDocument()

    act(() => {
      fakeSocket.connected = false
      fire('disconnect', 'transport close')
    })

    expect(screen.queryByText('Admin User is typing...')).not.toBeInTheDocument()
  })

  it('marks the connection offline and disables the composer when the socket disconnects', async () => {
    mockedList.mockResolvedValue({ data: [], meta: { ...meta, total: 0 } })
    const user = userEvent.setup()
    renderChatPage()

    act(() => {
      fire('connect')
    })
    const input = screen.getByPlaceholderText('Type a message...')
    await user.type(input, 'Pending message')
    const sendButton = screen.getByRole('button', { name: /send/i })
    expect(sendButton).toBeEnabled()

    act(() => {
      fakeSocket.connected = false
      fire('disconnect', 'transport close')
    })

    expect(screen.getByText('Offline')).toBeInTheDocument()
    expect(input).toBeDisabled()
    expect(sendButton).toBeDisabled()
  })
})
