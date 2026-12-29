import { Button, Form, Popconfirm } from 'antd'
import type { TableProps } from 'antd'
import { smsApi } from '@/shared/api/endpoints'
import { useApiMutation, useTableQuery, useTableState } from '@/shared/hooks'
import { formatDate } from '@/shared/lib/utils'
import type { SmsOptOut, SmsOptOutListResponse } from '@/shared/types/api'

export type OptOutAddForm = { phone: string; source?: string }

export function useOptOutsTab() {
  const table = useTableState('createdAt', 10)
  const [addForm] = Form.useForm<OptOutAddForm>()

  const list = useTableQuery<SmsOptOutListResponse, SmsOptOut>({
    table,
    includeSort: false,
    queryKey: (params) => ['sms', 'opt-outs', params],
    queryFn: (params) => smsApi.listOptOuts(params),
  })

  const addMutation = useApiMutation({
    mutationFn: (values: OptOutAddForm) => smsApi.addOptOut(values),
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

  const submitAdd = (values: OptOutAddForm) => {
    addMutation.mutate({
      phone: values.phone.trim(),
      source: values.source?.trim() || undefined,
    })
  }

  return { table, list, addForm, addMutation, columns, submitAdd }
}
