import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { createChatSocket, sendChatMessage } from '@/shared/api/chat-socket'
import type { ChatSocket } from '@/shared/api/chat-socket'
import type {
  ChatMessage,
  ChatMessageEvent,
  ChatPresenceEvent,
  ChatSendAck,
  ChatTypingEvent,
  ChatUser,
} from '@/shared/types/api'
import { CHAT_MESSAGES_QUERY_KEY } from './constants'

export function useChatSocket() {
  const queryClient = useQueryClient()
  const socketRef = useRef<ChatSocket | null>(null)
  const hadConnectedRef = useRef(false)
  const seenLiveIdsRef = useRef(new Set<number>())

  const [liveMessages, setLiveMessages] = useState<ChatMessage[]>([])
  const [onlineUsers, setOnlineUsers] = useState<ChatUser[]>([])
  const [typingUsers, setTypingUsers] = useState<ChatUser[]>([])
  const [connected, setConnected] = useState(false)
  const [connectionError, setConnectionError] = useState<string | null>(null)

  const addLiveMessage = useCallback((message: ChatMessage) => {
    if (seenLiveIdsRef.current.has(message.id)) return
    seenLiveIdsRef.current.add(message.id)
    setLiveMessages((prev) => [...prev, message])
  }, [])

  useEffect(() => {
    const socket = createChatSocket()
    socketRef.current = socket

    const handleConnect = () => {
      setConnected(true)
      setConnectionError(null)
      if (hadConnectedRef.current) {
        void queryClient.invalidateQueries({ queryKey: CHAT_MESSAGES_QUERY_KEY })
      }
      hadConnectedRef.current = true
    }
    const handleDisconnect = () => {
      setConnected(false)
      setTypingUsers((prev) => (prev.length === 0 ? prev : []))
    }
    const handleConnectError = (error: Error) => {
      setConnected(false)
      setConnectionError(error.message || 'Unable to connect to chat')
    }
    const handleMessage = (payload: ChatMessageEvent) => {
      addLiveMessage(payload.data)
    }
    const handlePresence = (payload: ChatPresenceEvent) => {
      setOnlineUsers(payload.data)
    }
    const handleTyping = (payload: ChatTypingEvent) => {
      const { user, isTyping } = payload.data
      setTypingUsers((prev) => {
        const exists = prev.some((item) => item.id === user.id)
        if (!isTyping) {
          return exists ? prev.filter((item) => item.id !== user.id) : prev
        }
        if (!exists) return [...prev, user]
        return prev.map((item) => (item.id === user.id ? user : item))
      })
    }

    socket.on('connect', handleConnect)
    socket.on('disconnect', handleDisconnect)
    socket.on('connect_error', handleConnectError)
    socket.on('message:new', handleMessage)
    socket.on('presence:online', handlePresence)
    socket.on('typing:update', handleTyping)

    return () => {
      if (socket.connected) {
        socket.emit('typing', { isTyping: false })
      }
      socket.off('connect', handleConnect)
      socket.off('disconnect', handleDisconnect)
      socket.off('connect_error', handleConnectError)
      socket.off('message:new', handleMessage)
      socket.off('presence:online', handlePresence)
      socket.off('typing:update', handleTyping)
      socket.disconnect()
      socketRef.current = null
    }
  }, [addLiveMessage, queryClient])

  const emitTyping = useCallback((isTyping: boolean) => {
    const socket = socketRef.current
    if (socket?.connected) {
      socket.emit('typing', { isTyping })
    }
  }, [])

  const sendMessage = useCallback(async (content: string): Promise<ChatSendAck> => {
    const socket = socketRef.current
    if (!socket?.connected) {
      return { ok: false, error: 'Chat is not connected' }
    }
    return sendChatMessage(socket, content)
  }, [])

  return {
    liveMessages,
    onlineUsers,
    typingUsers,
    connected,
    connectionError,
    addLiveMessage,
    emitTyping,
    sendMessage,
  }
}
