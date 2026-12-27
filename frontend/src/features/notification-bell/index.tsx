import { BellOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Badge, Button, Tooltip } from 'antd'
import { useNavigate } from 'react-router-dom'
import { useSessionStore } from '@/entities/session/model'
import { notificationsApi } from '@/shared/api/endpoints'
import { useNotificationsStream } from './use-notifications-stream'

export function NotificationBell() {
  const navigate = useNavigate()
  const accessToken = useSessionStore((s) => s.accessToken)

  useNotificationsStream()

  const unreadQuery = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: notificationsApi.unreadCount,
    enabled: Boolean(accessToken),
    refetchInterval: 60000,
    retry: false,
  })

  const count = unreadQuery.data ?? 0

  return (
    <Tooltip title="Notifications">
      <Badge count={count} size="small" overflowCount={99}>
        <Button
          type="text"
          shape="circle"
          icon={<BellOutlined />}
          aria-label="Notifications"
          onClick={() => navigate('/notifications')}
        />
      </Badge>
    </Tooltip>
  )
}
