import { Button, Popconfirm, Space } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { formatDate, formatMoney } from '@/shared/lib/utils'
import { BooleanTag, StatusTag } from '@/shared/ui'
import type { Product, ProductV2 } from '@/shared/types/api'

export type ProductColumnActions = {
  canWrite: boolean
  onView: (id: number) => void
  onEdit: (product: Product) => void
  onRemove: (id: number) => void
}

export function productColumns({
  canWrite,
  onView,
  onEdit,
  onRemove,
}: ProductColumnActions): ColumnsType<Product | ProductV2> {
  return [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: 'SKU', dataIndex: 'sku', width: 120 },
    { title: 'Name', dataIndex: 'name', ellipsis: true },
    {
      title: 'Category',
      dataIndex: 'category',
      width: 130,
      render: (v: string) => <StatusTag value={v} />,
    },
    {
      title: 'Price',
      dataIndex: 'price',
      width: 120,
      render: (v: number | string) => formatMoney(v),
    },
    { title: 'Stock', dataIndex: 'stock', width: 90 },
    {
      title: 'Rating',
      dataIndex: 'rating',
      width: 90,
      render: (v: number | string | null) => (v === null ? '-' : v),
    },
    {
      title: 'Active',
      dataIndex: 'isActive',
      width: 90,
      render: (v: boolean) => <BooleanTag value={v} />,
    },
    { title: 'Created', dataIndex: 'createdAt', width: 170, render: (v: string) => formatDate(v) },
    {
      title: 'Actions',
      key: 'actions',
      width: 200,
      render: (_, record) => (
        <Space size="small">
          <Button size="small" onClick={() => onView(record.id)}>
            View
          </Button>
          {canWrite && (
            <Button size="small" onClick={() => onEdit(record)}>
              Edit
            </Button>
          )}
          {canWrite && (
            <Popconfirm
              title="Deactivate product?"
              onConfirm={() => onRemove(record.id)}
              okText="Deactivate"
              okButtonProps={{ danger: true }}
            >
              <Button size="small" danger>
                Delete
              </Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ]
}
