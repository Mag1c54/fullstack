import { memo } from 'react'
import { Avatar, Typography, theme } from 'antd'
import { formatDate } from '@/shared/lib/utils'
import type { ChatMessage } from '@/shared/types/api'
import { getInitials, isOwnMessage } from './utils'

interface ChatMessageItemProps {
  message: ChatMessage
  currentUserId?: number
  currentUserName?: string
  currentUserEmail?: string
}

const rowStyle = {
  display: 'flex',
  gap: 8,
} as const

const contentStyle = {
  maxWidth: '75%',
} as const

const metaStyle = {
  display: 'flex',
  gap: 8,
  marginBottom: 4,
} as const

const textStyle = { fontSize: 12 } as const

const bubbleStyle = {
  borderRadius: 12,
  padding: '8px 12px',
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
} as const

export const ChatMessageItem = memo(function ChatMessageItem({
  message,
  currentUserId,
  currentUserName,
  currentUserEmail,
}: ChatMessageItemProps) {
  const { token } = theme.useToken()
  const own = isOwnMessage(message, currentUserId)
  const justifyContent = own ? 'flex-end' : 'flex-start'

  return (
    <div style={{ ...rowStyle, justifyContent }}>
      {!own && <Avatar>{getInitials(message.author?.name, message.author?.email)}</Avatar>}
      <div style={contentStyle}>
        <div style={{ ...metaStyle, justifyContent }}>
          <Typography.Text strong style={textStyle}>
            {own ? 'You' : (message.author?.name ?? 'Unknown')}
          </Typography.Text>
          <Typography.Text type="secondary" style={textStyle}>
            {formatDate(message.createdAt)}
          </Typography.Text>
        </div>
        <div
          style={{
            ...bubbleStyle,
            background: own ? token.colorPrimary : token.colorBgContainer,
            color: own ? '#fff' : token.colorText,
            border: own ? 'none' : `1px solid ${token.colorBorderSecondary}`,
          }}
        >
          {message.content}
        </div>
      </div>
      {own && (
        <Avatar style={{ background: token.colorPrimary }}>{getInitials(currentUserName, currentUserEmail)}</Avatar>
      )}
    </div>
  )
})
