import { useQuery } from '@tanstack/react-query'
import { Button, Form, Input, Popconfirm } from 'antd'
import type { TableProps } from 'antd'
import { smsApi } from '@/shared/api/endpoints'
import { useApiMutation, useTableState } from '@/shared/hooks'
import { formatDate } from '@/shared/lib/utils'
import { DataTable, FilterBar } from '@/shared/ui'
import type { SmsOptOut } from '@/shared/types/api'

type AddForm = { phone: string; source?: string }

export function OptOutsTab() {
  const table = useTableState('createdAt', 10)
  const [addForm] = Form.useForm<AddForm>()

  const params = { page: table.page, limit: table.limit }
  const listQuery = useQuery({
    queryKey: ['sms', 'opt-outs', params],
    queryFn: () => smsApi.listOptOuts(params),
  })

  const addMutation = useApiMutation({
    mutationFn: (values: AddForm) => smsApi.addOptOut(values),
    successMessage: 'Phone added to opt-outs',
    invalidateKeys: [['sms', 'opt-outs']],
    onSuccess: () => addForm.resetFields(),
  })

  const deleteMutation = useApiMutation({
    mutationFn: smsApi.removeOptOut,
    successMessage: 'Opt-out removed',
    invalidateKeys: [['sms', 'opt-outs']],
  })

  const columns: TableProps<SmsOptOut>['columns'] = [
    { title: 'Phone', dataIndex: 'phone' },
    { title: 'Source', dataIndex: 'source', width: 180, render: (value: string | null) => value ?? '-' },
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
          title="Remove from opt-out list?"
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
              phone: values.phone.trim(),
              source: values.source?.trim() || undefined,
            })
          }
        >
          <Form.Item name="phone" rules={[{ required: true }]}>
            <Input placeholder="+79991234567" style={{ width: 200 }} />
          </Form.Item>
          <Form.Item name="source">
            <Input placeholder="source (admin)" style={{ width: 150 }} />
          </Form.Item>
          <Form.Item>
            <Button type="primary" htmlType="submit" loading={addMutation.isPending}>
              Add opt-out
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
