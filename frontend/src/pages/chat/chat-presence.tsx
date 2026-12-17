import { TeamOutlined } from '@ant-design/icons'
import { Badge, Space, Tag, Typography } from 'antd'
import type { ChatUser } from '@/shared/types/api'
import { formatTypingText } from './utils'

interface ChatStatusProps {
  onlineCount: number
  connected: boolean
}

export function ChatStatus({ onlineCount, connected }: ChatStatusProps) {
  return (
    <Space size={12}>
      <Tag icon={<TeamOutlined />}>{onlineCount} online</Tag>
      <Badge status={connected ? 'success' : 'error'} text={connected ? 'Connected' : 'Offline'} />
    </Space>
  )
}

interface OnlineUsersBarProps {
  users: ChatUser[]
  currentUserId?: number
  borderColor: string
}

export function OnlineUsersBar({ users, currentUserId, borderColor }: OnlineUsersBarProps) {
  if (users.length === 0) return null

  const text = users.map((user) => `${user.name || user.email}${user.id === currentUserId ? ' (you)' : ''}`).join(', ')

  return (
    <div style={{ padding: '8px 16px', borderBottom: `1px solid ${borderColor}` }}>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        Online: {text}
      </Typography.Text>
    </div>
  )
}

interface TypingIndicatorProps {
  users: ChatUser[]
  currentUserId?: number
  borderColor: string
}

export function TypingIndicator({ users, currentUserId, borderColor }: TypingIndicatorProps) {
  const text = formatTypingText(users, currentUserId)

  return (
    <div
      style={{
        padding: '8px 16px',
        minHeight: 38,
        borderTop: `1px solid ${borderColor}`,
      }}
    >
      {text && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {text}
        </Typography.Text>
      )}
    </div>
  )
}
