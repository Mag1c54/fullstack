import { useCallback, useRef, useState } from 'react'
import { App as AntApp } from 'antd'
import { getErrorMessage } from '@/shared/lib/utils'
import type { ChatMessage, ChatSendAck } from '@/shared/types/api'
import { CHAT_TYPING_THROTTLE_MS } from './constants'

interface UseChatComposerOptions {
  connected: boolean
  sendMessage: (content: string) => Promise<ChatSendAck>
  onMessageCreated: (message: ChatMessage) => void
  onTyping: (isTyping: boolean) => void
}

export function useChatComposer({ connected, sendMessage, onMessageCreated, onTyping }: UseChatComposerOptions) {
  const { message } = AntApp.useApp()
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const lastTypingEmitRef = useRef(0)

  const stopTyping = useCallback(() => {
    lastTypingEmitRef.current = 0
    onTyping(false)
  }, [onTyping])

  const handleDraftChange = useCallback(
    (value: string) => {
      setDraft(value)
      if (!connected) return

      if (!value.trim()) {
        stopTyping()
        return
      }

      const now = Date.now()
      if (now - lastTypingEmitRef.current >= CHAT_TYPING_THROTTLE_MS) {
        lastTypingEmitRef.current = now
        onTyping(true)
      }
    },
    [connected, onTyping, stopTyping],
  )

  const handleSend = useCallback(async () => {
    const content = draft.trim()
    if (!content || !connected || sending) return

    setSending(true)
    try {
      const response = await sendMessage(content)
      if (!response.ok) {
        message.error(response.error)
        return
      }
      onMessageCreated(response.data)
      setDraft('')
      stopTyping()
    } catch (error) {
      message.error(getErrorMessage(error))
    } finally {
      setSending(false)
    }
  }, [connected, draft, message, onMessageCreated, sendMessage, sending, stopTyping])

  return {
    draft,
    sending,
    canSend: connected && draft.trim().length > 0,
    handleDraftChange,
    handleSend,
  }
}
