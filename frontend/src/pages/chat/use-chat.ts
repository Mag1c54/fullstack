import { useCallback, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { chatApi } from '@/shared/api/endpoints'
import { CHAT_HISTORY_LIMIT, CHAT_MESSAGES_QUERY_KEY } from './constants'
import { useChatSocket } from './use-chat-socket'
import { mergeChatMessages } from './utils'

export function useChat() {
  const {
    liveMessages,
    onlineUsers,
    typingUsers,
    connected,
    connectionError,
    addLiveMessage,
    emitTyping,
    sendMessage,
  } = useChatSocket()

  const {
    data: history,
    error: historyError,
    isError: historyIsError,
    isLoading: historyLoading,
    refetch,
  } = useQuery({
    queryKey: CHAT_MESSAGES_QUERY_KEY,
    queryFn: () => chatApi.list({ page: 1, limit: CHAT_HISTORY_LIMIT }),
  })

  const messages = useMemo(() => mergeChatMessages(history?.data, liveMessages), [history?.data, liveMessages])

  const retryHistory = useCallback(() => {
    void refetch()
  }, [refetch])

  return {
    messages,
    onlineUsers,
    typingUsers,
    connected,
    connectionError,
    historyLoading,
    historyIsError,
    historyError,
    retryHistory,
    addLiveMessage,
    emitTyping,
    sendMessage,
  }
}
