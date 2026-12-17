import { io, type Socket } from 'socket.io-client'
import { refreshAccessToken } from '@/shared/api/http'
import { getSessionBridge } from '@/shared/api/session-bridge'
import type {
  ChatMessageEvent,
  ChatPresenceEvent,
  ChatSendAck,
  ChatSendPayload,
  ChatTypingEvent,
} from '@/shared/types/api'

export interface ChatServerToClientEvents {
  'message:new': (payload: ChatMessageEvent) => void
  'presence:online': (payload: ChatPresenceEvent) => void
  'typing:update': (payload: ChatTypingEvent) => void
}

export interface ChatClientToServerEvents {
  'message:send': (payload: ChatSendPayload, ack: (response: ChatSendAck) => void) => void
  typing: (payload: { isTyping: boolean }) => void
}

export type ChatSocket = Socket<ChatServerToClientEvents, ChatClientToServerEvents>

const AUTH_ERROR_MESSAGES = new Set(['Authentication is required', 'The access token is invalid or has expired'])

/**
 * Creates a Socket.IO connection to the `/chat` namespace. The token is read on
 * every reconnect attempt, and an expired session is refreshed once before
 * reconnecting after the server closes the socket.
 */
export function createChatSocket(): ChatSocket {
  const socket: ChatSocket = io('/chat', {
    path: '/socket.io',
    auth: (callback) => {
      callback({ token: getSessionBridge()?.getAccessToken() ?? '' })
    },
  })

  let recoveryAttempted = false

  const recoverSession = async () => {
    if (recoveryAttempted) return
    recoveryAttempted = true
    const token = await refreshAccessToken()
    if (token && socket.disconnected) {
      socket.connect()
    }
  }

  socket.on('connect', () => {
    recoveryAttempted = false
  })
  socket.on('disconnect', (reason) => {
    if (reason === 'io server disconnect') {
      void recoverSession()
    }
  })
  socket.on('connect_error', (error) => {
    if (AUTH_ERROR_MESSAGES.has(error.message)) {
      void recoverSession()
    }
  })

  return socket
}

export function sendChatMessage(socket: ChatSocket, content: string, timeoutMs = 10_000): Promise<ChatSendAck> {
  return new Promise((resolve) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      resolve({ ok: false, error: 'The server did not respond in time' })
    }, timeoutMs)

    socket.emit('message:send', { content }, (response) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(response)
    })
  })
}
