import { Button, Popconfirm, Space } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { STATUS_COLORS } from '@/shared/lib/dictionaries'
import { formatDate } from '@/shared/lib/utils'
import { StatusTag } from '@/shared/ui'
import type { TaskStatus } from '@/shared/types'
import type { Task } from '@/shared/types/api'

export type TaskColumnActions = {
  canWrite: boolean
  isAdmin: boolean
  onView: (id: number) => void
  onEdit: (task: Task) => void
  onRemove: (id: number) => void
}

export function taskColumns({ canWrite, isAdmin, onView, onEdit, onRemove }: TaskColumnActions): ColumnsType<Task> {
  return [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: 'Title', dataIndex: 'title' },
    { title: 'Description', dataIndex: 'description', ellipsis: true, render: (v: string | null) => v ?? '-' },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 130,
      render: (v: TaskStatus) => <StatusTag value={v} colors={STATUS_COLORS.task} />,
    },
    {
      title: 'Assignee',
      dataIndex: 'assignedEmployee',
      width: 200,
      render: (_: unknown, r) => (r.assignedEmployee ? `${r.assignedEmployee.name} (#${r.assignedEmployee.id})` : '-'),
    },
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
          {canWrite && (
            <Button size="small" onClick={() => onEdit(record)}>
              Edit
            </Button>
          )}
          {isAdmin && (
            <Popconfirm
              title="Delete task?"
              onConfirm={() => onRemove(record.id)}
              okText="Delete"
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
