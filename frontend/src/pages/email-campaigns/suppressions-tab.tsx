import { useQuery } from '@tanstack/react-query'
import { Button, Form, Input, Popconfirm, Select } from 'antd'
import type { TableProps } from 'antd'
import { emailApi } from '@/shared/api/endpoints'
import { useApiMutation, useTableState } from '@/shared/hooks'
import { formatDate } from '@/shared/lib/utils'
import { DataTable, FilterBar } from '@/shared/ui'
import type { EmailSuppression } from '@/shared/types/api'

type AddForm = {
  email: string
  reason: 'unsubscribed' | 'hard_bounce' | 'complaint'
  source?: string
}

const REASON_OPTIONS = [
  { value: 'unsubscribed', label: 'unsubscribed' },
  { value: 'hard_bounce', label: 'hard_bounce' },
  { value: 'complaint', label: 'complaint' },
]

export function SuppressionsTab() {
  const table = useTableState('createdAt', 10)
  const [addForm] = Form.useForm<AddForm>()

  const params = { page: table.page, limit: table.limit }
  const listQuery = useQuery({
    queryKey: ['email', 'suppressions', params],
    queryFn: () => emailApi.listSuppressions(params),
  })

  const addMutation = useApiMutation({
    mutationFn: (values: AddForm) => emailApi.addSuppression(values),
    successMessage: 'Email added to suppressions',
    invalidateKeys: [['email', 'suppressions']],
    onSuccess: () => addForm.resetFields(),
  })

  const deleteMutation = useApiMutation({
    mutationFn: emailApi.removeSuppression,
    successMessage: 'Suppression removed',
    invalidateKeys: [['email', 'suppressions']],
  })

  const columns: TableProps<EmailSuppression>['columns'] = [
    { title: 'Email', dataIndex: 'email' },
    { title: 'Reason', dataIndex: 'reason', width: 150 },
    { title: 'Source', dataIndex: 'source', width: 150, render: (value: string | null) => value ?? '-' },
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
      render: (_: unknown, record) => (
        <Popconfirm
          title="Remove from suppression list?"
          onConfirm={() => deleteMutation.mutate(record.id)}
          okText="Remove"
          cancelText="Cancel"
        >
          <Button size="small" danger>
            Remove
          </Button>
        </Popconfirm>
      ),
    },
  ]

  return (
    <>
      <FilterBar>
        <Form<AddForm>
          form={addForm}
          layout="inline"
          onFinish={(values) =>
            addMutation.mutate({
              email: values.email.trim().toLowerCase(),
              reason: values.reason,
              source: values.source?.trim() || undefined,
            })
          }
          initialValues={{ reason: 'unsubscribed' }}
        >
          <Form.Item name="email" rules={[{ required: true }, { type: 'email' }]}>
            <Input placeholder="user@example.com" style={{ width: 240 }} />
          </Form.Item>
          <Form.Item name="reason">
            <Select options={REASON_OPTIONS} style={{ width: 150 }} />
          </Form.Item>
          <Form.Item name="source">
            <Input placeholder="source (admin)" style={{ width: 150 }} />
          </Form.Item>
          <Form.Item>
            <Button type="primary" htmlType="submit" loading={addMutation.isPending}>
              Add suppression
            </Button>
          </Form.Item>
        </Form>
      </FilterBar>

      <DataTable
        columns={columns}
        dataSource={listQuery.data?.data ?? []}
        loading={listQuery.isLoading || listQuery.isFetching}
        error={listQuery.error}
        onRetry={() => void listQuery.refetch()}
        pagination={{ ...table.pagination, total: listQuery.data?.meta.total ?? 0 }}
      />
    </>
  )
}
