import { memo } from 'react'
import { SendOutlined } from '@ant-design/icons'
import { Button, Input } from 'antd'
import type { ChatMessage, ChatSendAck } from '@/shared/types/api'
import { CHAT_MAX_MESSAGE_LENGTH } from './constants'
import { useChatComposer } from './use-chat-composer'

interface ChatComposerProps {
  connected: boolean
  sendMessage: (content: string) => Promise<ChatSendAck>
  onMessageCreated: (message: ChatMessage) => void
  onTyping: (isTyping: boolean) => void
}

const rowStyle = {
  padding: '0 16px 12px',
  display: 'flex',
  gap: 8,
  alignItems: 'flex-end',
} as const

export const ChatComposer = memo(function ChatComposer({
  connected,
  sendMessage,
  onMessageCreated,
  onTyping,
}: ChatComposerProps) {
  const { draft, sending, canSend, handleDraftChange, handleSend } = useChatComposer({
    connected,
    sendMessage,
    onMessageCreated,
    onTyping,
  })

  return (
    <div style={rowStyle}>
      <Input.TextArea
        value={draft}
        onChange={(event) => handleDraftChange(event.target.value)}
        onPressEnter={(event) => {
          if (!event.shiftKey) {
            event.preventDefault()
            void handleSend()
          }
        }}
        placeholder={connected ? 'Type a message...' : 'Waiting for connection...'}
        autoSize={{ minRows: 1, maxRows: 4 }}
        maxLength={CHAT_MAX_MESSAGE_LENGTH}
        disabled={!connected}
        aria-label="Message"
      />
      <Button
        type="primary"
        icon={<SendOutlined />}
        onClick={() => void handleSend()}
        loading={sending}
        disabled={!canSend}
      >
        Send
      </Button>
    </div>
  )
})
