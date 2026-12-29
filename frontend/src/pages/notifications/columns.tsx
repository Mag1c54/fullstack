import { CheckOutlined, DeleteOutlined } from '@ant-design/icons'
import { Button, Popconfirm, Space, Switch, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { formatDate } from '@/shared/lib/utils'
import type { NotificationItem } from '@/shared/types/api'

export const PREFERENCE_TYPES = [
  'order.paid',
  'payment.succeeded',
  'payment.refunded',
  'task.created',
  'task.updated',
  'task.deleted',
  'employee.created',
  'employee.updated',
  'employee.deleted',
  'notification.created',
]

export const PREFERENCE_CHANNELS = ['in_app', 'email', 'sms'] as const

export type NotificationColumnActions = {
  markReadPendingId?: string
  onMarkRead: (id: string) => void
  onRemove: (id: string) => void
}

export function notificationColumns({
  markReadPendingId,
  onMarkRead,
  onRemove,
}: NotificationColumnActions): ColumnsType<NotificationItem> {
  return [
    {
      title: 'Notification',
      dataIndex: 'title',
      render: (_: unknown, record) => (
        <Space direction="vertical" size={0}>
          <Space size={8}>
            <Typography.Text strong={!record.readAt}>{record.title}</Typography.Text>
            <Tag>{record.type}</Tag>
            {!record.readAt && <Tag color="blue">unread</Tag>}
          </Space>
          <Typography.Text type="secondary">{record.body}</Typography.Text>
        </Space>
      ),
    },
    {
      title: 'Created',
      dataIndex: 'createdAt',
      width: 190,
      render: (value: string) => formatDate(value),
    },
    {
      title: 'Read at',
      dataIndex: 'readAt',
      width: 190,
      render: (value: string | null) => (value ? formatDate(value) : '-'),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 150,
      render: (_: unknown, record) => (
        <Space size="small">
          {!record.readAt && (
            <Button
              size="small"
              icon={<CheckOutlined />}
              loading={markReadPendingId === record.id}
              onClick={() => onMarkRead(record.id)}
            >
              Read
            </Button>
          )}
          <Popconfirm
            title="Delete notification?"
            onConfirm={() => onRemove(record.id)}
            okText="Delete"
            cancelText="Cancel"
          >
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ]
}

export type PreferenceColumnActions = {
  ready: boolean
  isEnabled: (type: string, channel: string) => boolean
  pendingPreference?: { type: string; channel: string }
  onToggle: (type: string, channel: string, enabled: boolean) => void
}

export function preferenceColumns({
  ready,
  isEnabled,
  pendingPreference,
  onToggle,
}: PreferenceColumnActions): ColumnsType<{ type: string }> {
  return [
    { title: 'Notification type', dataIndex: 'type', key: 'type' },
    ...PREFERENCE_CHANNELS.map((channel) => ({
      title: channel,
      key: channel,
      width: 100,
      render: (_: unknown, record: { type: string }) => (
        <Switch
          size="small"
          checked={ready ? isEnabled(record.type, channel) : false}
          disabled={!ready}
          loading={pendingPreference?.type === record.type && pendingPreference?.channel === channel}
          onChange={(checked) => onToggle(record.type, channel, checked)}
        />
      ),
    })),
  ]
}
