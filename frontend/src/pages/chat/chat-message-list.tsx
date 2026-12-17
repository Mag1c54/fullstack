import { memo, useEffect, useRef } from 'react'
import { Empty, Space, Spin, theme } from 'antd'
import type { ChatMessage } from '@/shared/types/api'
import { ChatMessageItem } from './chat-message-item'

interface ChatMessageListProps {
  messages: ChatMessage[]
  loading: boolean
  currentUserId?: number
  currentUserName?: string
  currentUserEmail?: string
}

const centeredStyle = {
  height: '100%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
} as const

const listStyle = {
  height: 'calc(100vh - 400px)',
  minHeight: 320,
  overflowY: 'auto',
  padding: 16,
} as const

export const ChatMessageList = memo(function ChatMessageList({
  messages,
  loading,
  currentUserId,
  currentUserName,
  currentUserEmail,
}: ChatMessageListProps) {
  const { token } = theme.useToken()
  const listEndRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    listEndRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' })
  }, [messages.length])

  return (
    <div style={{ ...listStyle, background: token.colorFillQuaternary }}>
      {loading && messages.length === 0 ? (
        <div style={centeredStyle}>
          <Spin tip="Loading chat history..." />
        </div>
      ) : messages.length === 0 ? (
        <div style={centeredStyle}>
          <Empty description="No messages yet. Start the conversation!" image={Empty.PRESENTED_IMAGE_SIMPLE} />
        </div>
      ) : (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          {messages.map((message) => (
            <ChatMessageItem
              key={message.id}
              message={message}
              currentUserId={currentUserId}
              currentUserName={currentUserName}
              currentUserEmail={currentUserEmail}
            />
          ))}
          <div ref={listEndRef} />
        </Space>
      )}
    </div>
  )
})
