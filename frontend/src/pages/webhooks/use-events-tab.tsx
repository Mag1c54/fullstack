import { useState } from 'react'
import type { TableProps } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { webhooksApi } from '@/shared/api/endpoints'
import { formatDate } from '@/shared/lib/utils'
import type { WebhookEventRecord } from '@/shared/types/api'

export function useEventsTab() {
  const [selected, setSelected] = useState<WebhookEventRecord | null>(null)

  const eventsQuery = useQuery({
    queryKey: ['webhooks', 'events'],
    queryFn: webhooksApi.events,
  })

  const catalog = eventsQuery.data?.catalog ?? []
  const recent = eventsQuery.data?.recent ?? []

  const columns: TableProps<WebhookEventRecord>['columns'] = [
    { title: 'Type', dataIndex: 'type', width: 220 },
    { title: 'Version', dataIndex: 'version', width: 90 },
    { title: 'Source', dataIndex: 'source', width: 160 },
    {
      title: 'Created',
      dataIndex: 'createdAt',
      width: 190,
      render: (value: string) => formatDate(value),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 110,
      render: (_: unknown, record) => <a onClick={() => setSelected(record)}>View payload</a>,
    },
  ]

  return {
    eventsQuery,
    catalog,
    recent,
    selected,
    setSelected,
    columns,
  }
}
