import { Card, Space, Table, Tag, Typography } from 'antd'
import { JsonDrawer } from '@/shared/ui'
import type { WebhookEventRecord } from '@/shared/types/api'
import { useEventsTab } from './use-events-tab'

export function EventsTab() {
  const { eventsQuery, catalog, recent, selected, setSelected, columns } = useEventsTab()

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
