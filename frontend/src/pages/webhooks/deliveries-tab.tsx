import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Drawer, Select, Space, Spin, Table, Typography } from 'antd'
import type { TableProps } from 'antd'
import { webhooksApi } from '@/shared/api/endpoints'
import { useApiMutation, useTableState } from '@/shared/hooks'
import { STATUS_COLORS, WEBHOOK_DELIVERY_STATUS_OPTIONS } from '@/shared/lib/dictionaries'
import { formatDate, getErrorMessage } from '@/shared/lib/utils'
import { DataTable, FilterBar, JsonPreview, StatusTag } from '@/shared/ui'
import type { WebhookDelivery, WebhookDeliveryAttempt, WebhookDeliveryStatus } from '@/shared/types/api'

export function DeliveriesTab() {
  const table = useTableState('createdAt', 10)
  const [statusFilter, setStatusFilter] = useState<WebhookDeliveryStatus>()
  const [eventTypeFilter, setEventTypeFilter] = useState<string>()
  const [detailId, setDetailId] = useState<string | null>(null)

  const params = {
    page: table.page,
    limit: table.limit,
    status: statusFilter,
    eventType: eventTypeFilter,
  }

  const listQuery = useQuery({
    queryKey: ['webhooks', 'deliveries', params],
    queryFn: () => webhooksApi.listDeliveries(params),
  })

  const eventsQuery = useQuery({
    queryKey: ['webhooks', 'events'],
    queryFn: webhooksApi.events,
  })

  const detailQuery = useQuery({
    queryKey: ['webhooks', 'delivery', detailId],
    queryFn: () => webhooksApi.getDelivery(detailId ?? ''),
    enabled: detailId !== null,
  })

  const retryMutation = useApiMutation({
    mutationFn: webhooksApi.retryDelivery,
    successMessage: 'Delivery re-queued',
    invalidateKeys: [
      ['webhooks', 'deliveries'],
      ['webhooks', 'delivery'],
    ],
  })

  const columns: TableProps<WebhookDelivery>['columns'] = [
    { title: 'Event', dataIndex: 'eventType', width: 200 },
    {
      title: 'Endpoint',
      dataIndex: 'endpoint',
      width: 220,
      render: (endpoint: WebhookDelivery['endpoint']) => endpoint?.url ?? '-',
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 110,
      render: (value: string) => <StatusTag value={value} colors={STATUS_COLORS.webhook} />,
    },
    { title: 'Attempts', dataIndex: 'attempts', width: 90 },
    {
      title: 'Last code',
      dataIndex: 'lastStatusCode',
      width: 100,
      render: (value: number | null) => value ?? '-',
    },
    {
      title: 'Created',
      dataIndex: 'createdAt',
      width: 180,
      render: (value: string) => formatDate(value),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 160,
      render: (_: unknown, record) => (
        <Space size="small">
          <Button size="small" onClick={() => setDetailId(record.id)}>
            Details
          </Button>
          <Button
            size="small"
            loading={retryMutation.isPending && retryMutation.variables === record.id}
            onClick={() => retryMutation.mutate(record.id)}
          >
            Retry
          </Button>
        </Space>
      ),
    },
  ]

  const attemptColumns: TableProps<WebhookDeliveryAttempt>['columns'] = [
    { title: '#', dataIndex: 'attemptNumber', width: 50 },
    {
      title: 'Status',
      dataIndex: 'statusCode',
      width: 80,
      render: (value: number | null) => value ?? '-',
    },
    { title: 'Duration (ms)', dataIndex: 'durationMs', width: 120 },
    { title: 'Error', dataIndex: 'error', render: (value: string | null) => value ?? '-' },
    {
      title: 'Created',
      dataIndex: 'createdAt',
      width: 170,
      render: (value: string) => formatDate(value),
    },
  ]

  const detail = detailQuery.data

  return (
    <>
      <FilterBar>
        <Select
          placeholder="Status"
          allowClear
          options={WEBHOOK_DELIVERY_STATUS_OPTIONS}
          value={statusFilter}
          onChange={(value) => {
            setStatusFilter(value)
            table.resetPage()
          }}
          style={{ width: 160 }}
        />
        <Select
          placeholder="Event type"
          allowClear
          showSearch
          options={(eventsQuery.data?.catalog ?? []).map((event) => ({ value: event, label: event }))}
          value={eventTypeFilter}
          onChange={(value) => {
            setEventTypeFilter(value)
            table.resetPage()
          }}
          style={{ width: 240 }}
        />
        <Button
          onClick={() => {
            setStatusFilter(undefined)
            setEventTypeFilter(undefined)
            table.resetPage()
          }}
        >
          Reset
        </Button>
      </FilterBar>

      <DataTable
        columns={columns}
        dataSource={listQuery.data?.data ?? []}
        loading={listQuery.isLoading || listQuery.isFetching}
        error={listQuery.error}
        onRetry={() => void listQuery.refetch()}
        scrollX={1100}
        pagination={{ ...table.pagination, total: listQuery.data?.meta.total ?? 0 }}
      />

      <Drawer
        title={detail ? `Delivery ${detail.id}` : 'Delivery'}
        open={detailId !== null}
        onClose={() => setDetailId(null)}
        size={720}
      >
        {detailQuery.isFetching && !detail ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '32px 0' }}>
            <Spin />
          </div>
        ) : detailQuery.isError ? (
          <Alert
            type="error"
            showIcon
            message="Failed to load delivery"
            description={getErrorMessage(detailQuery.error)}
            action={
              <Button size="small" onClick={() => void detailQuery.refetch()}>
                Retry
              </Button>
            }
          />
        ) : (
          detail && (
            <Space direction="vertical" size="middle" style={{ width: '100%' }}>
              <div className="kv">
                <span className="k">Event</span>
                <span>{detail.eventType}</span>
                <span className="k">Event ID</span>
                <span>{detail.eventId}</span>
                <span className="k">Status</span>
                <span>
                  <StatusTag value={detail.status} colors={STATUS_COLORS.webhook} />
                </span>
                <span className="k">Attempts</span>
                <span>{detail.attempts}</span>
                <span className="k">Last status code</span>
                <span>{detail.lastStatusCode ?? '-'}</span>
                <span className="k">Last error</span>
                <span>{detail.lastError ?? '-'}</span>
                <span className="k">Response snippet</span>
                <span>{detail.lastResponseSnippet ?? '-'}</span>
                <span className="k">Delivered at</span>
                <span>{detail.deliveredAt ? formatDate(detail.deliveredAt) : '-'}</span>
                <span className="k">Next attempt</span>
                <span>{detail.nextAttemptAt ? formatDate(detail.nextAttemptAt) : '-'}</span>
              </div>
              <div>
                <Typography.Text strong>Attempt history</Typography.Text>
                <Table<WebhookDeliveryAttempt>
                  rowKey="id"
                  size="small"
                  style={{ marginTop: 8 }}
                  pagination={false}
                  dataSource={detail.attemptHistory}
                  columns={attemptColumns}
                />
              </div>
              <div>
                <Typography.Text strong>Payload</Typography.Text>
                <JsonPreview value={detail.payload} />
              </div>
            </Space>
          )
        )}
      </Drawer>
    </>
  )
}
