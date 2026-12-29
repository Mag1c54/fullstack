import { CheckOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Segmented, Table, Typography } from 'antd'
import { getErrorMessage } from '@/shared/lib/utils'
import { PageHeader, VersionedDataTable } from '@/shared/ui'
import { useNotificationsPage } from './use-notifications'

export function NotificationsPage() {
  const {
    table,
    list,
    columns,
    readFilter,
    changeReadFilter,
    preferencesQuery,
    preferenceRows,
    preferenceColumns,
    markAllMutation,
  } = useNotificationsPage()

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
          onChange={(value) => changeReadFilter(value as 'all' | 'unread')}
        />
      </Card>

      <VersionedDataTable query={list.query} table={table} columns={columns} scrollX={900} />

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
            dataSource={preferenceRows}
            columns={preferenceColumns}
          />
        )}
      </Card>
    </>
  )
}
