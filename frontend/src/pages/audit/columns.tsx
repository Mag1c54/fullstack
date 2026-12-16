import { Button, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { formatDate } from '@/shared/lib/utils'
import type { AuditLog } from '@/shared/types/api'

type AuditColumnActions = {
  onView: (record: AuditLog) => void
}

export function auditColumns({ onView }: AuditColumnActions): ColumnsType<AuditLog> {
  return [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: 'Action', dataIndex: 'action', width: 200, render: (v: string) => <Tag color="blue">{v}</Tag> },
    {
      title: 'Entity',
      key: 'entity',
      width: 170,
      render: (_, r) => (r.entityType ? `${r.entityType}${r.entityId ? ` #${r.entityId}` : ''}` : '-'),
    },
    { title: 'Actor', dataIndex: 'actorId', width: 90, render: (v: number | null) => v ?? '-' },
    { title: 'Request ID', dataIndex: 'requestId', ellipsis: true, render: (v: string | null) => v ?? '-' },
    { title: 'Created', dataIndex: 'createdAt', width: 170, render: (v: string) => formatDate(v) },
    {
      title: 'Actions',
      key: 'actions',
      width: 90,
      render: (_, record) => (
        <Button size="small" onClick={() => onView(record)}>
          View
        </Button>
      ),
    },
  ]
}
