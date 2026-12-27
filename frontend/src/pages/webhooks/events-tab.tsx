import { useQuery } from '@tanstack/react-query'
import { Card, Space, Table, Tag, Typography } from 'antd'
import type { TableProps } from 'antd'
import { webhooksApi } from '@/shared/api/endpoints'
import { formatDate } from '@/shared/lib/utils'
import { JsonDrawer } from '@/shared/ui'
import { useState } from 'react'
import type { WebhookEventRecord } from '@/shared/types/api'

export function EventsTab() {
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

  return (
    <>
      <Card className="page-card" title="Event catalog" style={{ marginBottom: 16 }} loading={eventsQuery.isLoading}>
        <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
          Events published by services and available for webhook subscriptions.
        </Typography.Paragraph>
        <Space size={[8, 8]} wrap>
          {catalog.map((event) => (
            <Tag key={event}>{event}</Tag>
          ))}
        </Space>
      </Card>

      <Card className="page-card" title="Recent events">
        <Table<WebhookEventRecord>
          rowKey="id"
          size="small"
          loading={eventsQuery.isLoading}
          dataSource={recent}
          columns={columns}
          pagination={{ pageSize: 10, showSizeChanger: false }}
        />
      </Card>

      <JsonDrawer
        open={selected !== null}
        title={selected ? `Event ${selected.type}` : 'Event'}
        onClose={() => setSelected(null)}
        data={selected}
      />
    </>
  )
}
