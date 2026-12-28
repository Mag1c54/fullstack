import { useState } from 'react'
import { CheckOutlined, DeleteOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Card, Popconfirm, Segmented, Space, Switch, Table, Tag, Typography } from 'antd'
import type { TableProps } from 'antd'
import { notificationsApi } from '@/shared/api/endpoints'
import { useApiMutation, useTableState } from '@/shared/hooks'
import { formatDate, getErrorMessage } from '@/shared/lib/utils'
import { DataTable, PageHeader } from '@/shared/ui'
import type { NotificationItem } from '@/shared/types/api'

type ReadFilter = 'all' | 'unread'

const PREFERENCE_TYPES = [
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

const PREFERENCE_CHANNELS = ['in_app', 'email', 'sms'] as const

export function NotificationsPage() {
  const table = useTableState('createdAt', 10)
  const [readFilter, setReadFilter] = useState<ReadFilter>('all')

  const params = {
    page: table.page,
    limit: table.limit,
    unreadOnly: readFilter === 'unread' ? true : undefined,
  }

  const listQuery = useQuery({
    queryKey: ['notifications', 'list', params],
    queryFn: () => notificationsApi.list(params),
  })

  const preferencesQuery = useQuery({
    queryKey: ['notifications', 'preferences'],
    queryFn: notificationsApi.preferences,
  })

  const markReadMutation = useApiMutation({
    mutationFn: notificationsApi.markRead,
    successMessage: 'Notification marked as read',
    invalidateKeys: [['notifications']],
  })

  const markAllMutation = useApiMutation({
    mutationFn: notificationsApi.markAllRead,
    successMessage: (data) => `Marked as read: ${data.updated}`,
    invalidateKeys: [['notifications']],
  })

  const removeMutation = useApiMutation({
    mutationFn: notificationsApi.remove,
    successMessage: 'Notification deleted',
    invalidateKeys: [['notifications']],
  })

  const preferencesMutation = useApiMutation({
    mutationFn: notificationsApi.updatePreferences,
    successMessage: 'Preferences updated',
    invalidateKeys: [['notifications', 'preferences']],
  })

  const togglePreference = (type: string, channel: string, enabled: boolean) => {
    preferencesMutation.mutate([{ type, channel, enabled }])
  }

  const isEnabled = (type: string, channel: string) =>
    preferencesQuery.data?.find((item) => item.type === type && item.channel === channel)?.enabled ?? true

  const preferencesReady = preferencesQuery.isSuccess && preferencesQuery.data !== undefined

  const columns: TableProps<NotificationItem>['columns'] = [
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
              loading={markReadMutation.isPending && markReadMutation.variables === record.id}
              onClick={() => markReadMutation.mutate(record.id)}
            >
              Read
            </Button>
          )}
          <Popconfirm
            title="Delete notification?"
            onConfirm={() => removeMutation.mutate(record.id)}
            okText="Delete"
            cancelText="Cancel"
          >
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ]

  const preferenceColumns: TableProps<{ type: string }>['columns'] = [
    { title: 'Notification type', dataIndex: 'type', key: 'type' },
    ...PREFERENCE_CHANNELS.map((channel) => ({
      title: channel,
      key: channel,
      width: 100,
      render: (_: unknown, record: { type: string }) => (
        <Switch
          size="small"
          checked={preferencesReady ? isEnabled(record.type, channel) : false}
          disabled={!preferencesReady}
          loading={
            preferencesMutation.isPending &&
            preferencesMutation.variables?.[0]?.type === record.type &&
            preferencesMutation.variables?.[0]?.channel === channel
          }
          onChange={(checked) => togglePreference(record.type, channel, checked)}
        />
      ),
    })),
  ]

  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle="REST list with SSE live updates (GET /api/v1/notifications + /stream)."
        extra={
          <Button icon={<CheckOutlined />} loading={markAllMutation.isPending} onClick={() => markAllMutation.mutate()}>
            Mark all read
          </Button>
        }
      />

      <Card className="page-card" style={{ marginBottom: 16 }}>
        <Segmented
          value={readFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'unread', label: 'Unread only' },
          ]}
          onChange={(value) => {
            setReadFilter(value as ReadFilter)
            table.resetPage()
          }}
        />
      </Card>

      <DataTable
        columns={columns}
        dataSource={listQuery.data?.data ?? []}
        loading={listQuery.isLoading || listQuery.isFetching}
        error={listQuery.error}
        onRetry={() => void listQuery.refetch()}
        scrollX={900}
        pagination={{ ...table.pagination, total: listQuery.data?.meta.total ?? 0 }}
      />

      <Card
        className="page-card"
        title="Channel preferences"
        style={{ marginTop: 16 }}
        loading={preferencesQuery.isLoading}
      >
        <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
          Defaults to enabled when no preference was saved yet. Toggle to PATCH /api/v1/notifications/preferences.
        </Typography.Paragraph>
        {preferencesQuery.isError ? (
          <Alert
            type="error"
            showIcon
            message="Failed to load channel preferences"
            description={getErrorMessage(preferencesQuery.error)}
            action={
              <Button size="small" onClick={() => void preferencesQuery.refetch()}>
                Retry
              </Button>
            }
          />
        ) : (
          <Table<{ type: string }>
            rowKey="type"
            size="small"
            pagination={false}
            dataSource={PREFERENCE_TYPES.map((type) => ({ type }))}
            columns={preferenceColumns}
          />
        )}
      </Card>
    </>
  )
}
