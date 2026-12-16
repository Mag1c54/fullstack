import { Button, Popconfirm, Space } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { formatDate } from '@/shared/lib/utils'
import { BooleanTag } from '@/shared/ui'
import type { Department } from '@/shared/types/api'

export type DepartmentColumnActions = {
  canWrite: boolean
  isAdmin: boolean
  onView: (id: number) => void
  onEdit: (department: Department) => void
  onRemove: (id: number) => void
}

export function departmentColumns({
  canWrite,
  isAdmin,
  onView,
  onEdit,
  onRemove,
}: DepartmentColumnActions): ColumnsType<Department> {
  return [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: 'Name', dataIndex: 'name' },
    { title: 'Description', dataIndex: 'description', ellipsis: true, render: (v: string | null) => v ?? '-' },
    { title: 'Active', dataIndex: 'isActive', width: 90, render: (v: boolean) => <BooleanTag value={v} /> },
    { title: 'Created', dataIndex: 'createdAt', width: 170, render: (v: string) => formatDate(v) },
    {
      title: 'Actions',
      key: 'actions',
      width: 230,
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
          {isAdmin && record.isActive && (
            <Popconfirm
              title="Deactivate department?"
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
