import { Button, Popconfirm, Space } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { STATUS_COLORS } from '@/shared/lib/dictionaries'
import { formatDate } from '@/shared/lib/utils'
import { BooleanTag, StatusTag } from '@/shared/ui'
import type { User, UserRole } from '@/shared/types/api'

export type UserColumnActions = {
  currentUserId?: number
  onView: (id: number) => void
  onEdit: (user: User) => void
  onRemove: (id: number) => void
}

export function userColumns({ currentUserId, onView, onEdit, onRemove }: UserColumnActions): ColumnsType<User> {
  return [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: 'Name', dataIndex: 'name' },
    { title: 'Email', dataIndex: 'email', ellipsis: true },
    {
      title: 'Role',
      dataIndex: 'role',
      width: 110,
      render: (v: UserRole) => <StatusTag value={v} colors={STATUS_COLORS.role} />,
    },
    { title: 'Active', dataIndex: 'isActive', width: 90, render: (v: boolean) => <BooleanTag value={v} /> },
    { title: 'Created', dataIndex: 'createdAt', width: 170, render: (v: string) => formatDate(v) },
    {
      title: 'Actions',
      key: 'actions',
      width: 220,
      render: (_, record) => (
        <Space size="small">
          <Button size="small" onClick={() => onView(record.id)}>
            View
          </Button>
          <Button size="small" onClick={() => onEdit(record)}>
            Edit
          </Button>
          {record.id !== currentUserId && record.isActive && (
            <Popconfirm
              title="Deactivate this user?"
              onConfirm={() => onRemove(record.id)}
              okText="Deactivate"
              okButtonProps={{ danger: true }}
            >
              <Button size="small" danger>
                Deactivate
              </Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ]
}
