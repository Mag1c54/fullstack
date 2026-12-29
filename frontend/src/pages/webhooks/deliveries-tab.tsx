import { Alert, Button, Drawer, Select, Space, Spin, Table, Typography } from 'antd'
import { STATUS_COLORS, WEBHOOK_DELIVERY_STATUS_OPTIONS } from '@/shared/lib/dictionaries'
import { formatDate, getErrorMessage } from '@/shared/lib/utils'
import { FilterBar, JsonPreview, StatusTag, VersionedDataTable } from '@/shared/ui'
import type { WebhookDeliveryAttempt } from '@/shared/types/api'
import { useDeliveriesTab } from './use-deliveries-tab'

export function DeliveriesTab() {
  const {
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
  } = useDeliveriesTab()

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
        <Button onClick={resetFilters}>Reset</Button>
      </FilterBar>

      <VersionedDataTable query={list.query} table={table} columns={columns} scrollX={1100} />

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
