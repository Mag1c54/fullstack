import { Button, Popconfirm, Space, Upload } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import type { UploadProps } from 'antd'
import { STATUS_COLORS } from '@/shared/lib/dictionaries'
import { formatDate, formatMoney } from '@/shared/lib/utils'
import { BooleanTag, StatusTag } from '@/shared/ui'
import type { EmployeeStatus } from '@/shared/types'
import type { Employee } from '@/shared/types/api'

export type EmployeeColumnActions = {
  canWrite: boolean
  isAdmin: boolean
  uploadRequest: (id: number) => UploadProps['customRequest']
  onView: (id: number) => void
  onEdit: (employee: Employee) => void
  onRemove: (id: number) => void
  onDeleteImage: (id: number) => void
}

export function employeeColumns({
  canWrite,
  isAdmin,
  uploadRequest,
  onView,
  onEdit,
  onRemove,
  onDeleteImage,
}: EmployeeColumnActions): ColumnsType<Employee> {
  return [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: 'Name', dataIndex: 'name' },
    { title: 'Email', dataIndex: 'email', ellipsis: true },
    { title: 'Position', dataIndex: 'position', render: (v: string | null) => v ?? '-' },
    {
      title: 'Department',
      dataIndex: ['department', 'name'],
      render: (_: unknown, r) => r.department?.name ?? '-',
    },
    {
      title: 'Salary',
      dataIndex: 'salary',
      width: 120,
      render: (v: number | string | null) => (v === null ? '-' : formatMoney(v)),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 110,
      render: (v: EmployeeStatus) => <StatusTag value={v} colors={STATUS_COLORS.employee} />,
    },
    {
      title: 'Image',
      dataIndex: 'imageKey',
      width: 160,
      render: (v: string | null, record) => (
        <Space size="small">
          <BooleanTag value={Boolean(v)} />
          {canWrite && (
            <>
              <Upload showUploadList={false} customRequest={uploadRequest(record.id)}>
                <Button size="small">Upload</Button>
              </Upload>
              {v && (
                <Popconfirm
                  title="Remove image?"
                  onConfirm={() => onDeleteImage(record.id)}
                  okText="Remove"
                  okButtonProps={{ danger: true }}
                >
                  <Button size="small" danger>
                    Remove
                  </Button>
                </Popconfirm>
              )}
            </>
          )}
        </Space>
      ),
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
              title="Delete employee?"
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
