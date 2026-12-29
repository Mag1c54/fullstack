import { useState } from 'react'
import { Button, Space } from 'antd'
import type { TableProps } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { webhooksApi } from '@/shared/api/endpoints'
import { useApiMutation, useTableQuery, useTableState } from '@/shared/hooks'
import { STATUS_COLORS } from '@/shared/lib/dictionaries'
import { formatDate } from '@/shared/lib/utils'
import { StatusTag } from '@/shared/ui'
import type {
  WebhookDelivery,
  WebhookDeliveryAttempt,
  WebhookDeliveryListResponse,
  WebhookDeliveryStatus,
} from '@/shared/types/api'

export function useDeliveriesTab() {
  const table = useTableState('createdAt', 10)
  const [statusFilter, setStatusFilter] = useState<WebhookDeliveryStatus>()
  const [eventTypeFilter, setEventTypeFilter] = useState<string>()
  const [detailId, setDetailId] = useState<string | null>(null)

  const list = useTableQuery<WebhookDeliveryListResponse, WebhookDelivery>({
    table,
    includeSort: false,
    filters: {
      status: statusFilter,
      eventType: eventTypeFilter,
    },
    queryKey: (params) => ['webhooks', 'deliveries', params],
    queryFn: (params) => webhooksApi.listDeliveries(params),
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

  const resetFilters = () => {
    setStatusFilter(undefined)
    setEventTypeFilter(undefined)
    table.resetPage()
  }

  return {
    table,
    list,
    eventsQuery,
    detailQuery,
    detailId,
    statusFilter,
    setStatusFilter,
    eventTypeFilter,
    setEventTypeFilter,
    columns,
    attemptColumns,
    resetFilters,
    setDetailId,
  }
}
