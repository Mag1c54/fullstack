import { Button, Popconfirm, Select, Space } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { ORDER_NEXT_STATUSES, STATUS_COLORS } from '@/shared/lib/dictionaries'
import { formatDate, formatMoney } from '@/shared/lib/utils'
import { StatusTag } from '@/shared/ui'
import type { Order, OrderStatus } from '@/shared/types/api'

export type OrderColumnActions = {
  isStaff: boolean
  onView: (id: number) => void
  onStatusChange: (id: number, status: OrderStatus) => void
  onCancel: (id: number) => void
}

export function orderColumns({ isStaff, onView, onStatusChange, onCancel }: OrderColumnActions): ColumnsType<Order> {
  return [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: 'Order #', dataIndex: 'orderNumber', width: 180 },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 140,
      render: (v: OrderStatus) => <StatusTag value={v} colors={STATUS_COLORS.order} />,
    },
    { title: 'Total', dataIndex: 'total', width: 120, render: (v: number | string) => formatMoney(v) },
    { title: 'User', dataIndex: 'userId', width: 90 },
    {
      title: 'Items',
      key: 'items',
      width: 80,
      render: (_, r) => r.items?.length ?? 0,
    },
    { title: 'Created', dataIndex: 'createdAt', width: 170, render: (v: string) => formatDate(v) },
    {
      title: 'Actions',
      key: 'actions',
      width: 320,
      render: (_, record) => (
        <Space size="small" wrap>
          <Button size="small" onClick={() => onView(record.id)}>
            View
          </Button>
          {isStaff && ORDER_NEXT_STATUSES[record.status].length > 0 && (
            <Select
              key={record.status}
              size="small"
              placeholder="Set status"
              style={{ width: 130 }}
              options={ORDER_NEXT_STATUSES[record.status].map((s) => ({ value: s, label: s }))}
              onChange={(status) => onStatusChange(record.id, status)}
            />
          )}
          {record.status === 'pending' || record.status === 'paid' ? (
            <Popconfirm
              title="Cancel order and restore stock?"
              onConfirm={() => onCancel(record.id)}
              okText="Cancel order"
              okButtonProps={{ danger: true }}
            >
              <Button size="small" danger>
                Cancel
              </Button>
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ]
}
