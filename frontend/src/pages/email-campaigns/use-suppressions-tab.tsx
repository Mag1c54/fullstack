import { Button, Form, Popconfirm } from 'antd'
import type { TableProps } from 'antd'
import { emailApi } from '@/shared/api/endpoints'
import { useApiMutation, useTableQuery, useTableState } from '@/shared/hooks'
import { formatDate } from '@/shared/lib/utils'
import type { EmailSuppression, EmailSuppressionListResponse } from '@/shared/types/api'

export type SuppressionAddForm = {
  email: string
  reason: 'unsubscribed' | 'hard_bounce' | 'complaint'
  source?: string
}

export const SUPPRESSION_REASON_OPTIONS = [
  { value: 'unsubscribed', label: 'unsubscribed' },
  { value: 'hard_bounce', label: 'hard_bounce' },
  { value: 'complaint', label: 'complaint' },
]

export function useSuppressionsTab() {
  const table = useTableState('createdAt', 10)
  const [addForm] = Form.useForm<SuppressionAddForm>()

  const list = useTableQuery<EmailSuppressionListResponse, EmailSuppression>({
    table,
    includeSort: false,
    queryKey: (params) => ['email', 'suppressions', params],
    queryFn: (params) => emailApi.listSuppressions(params),
  })

  const addMutation = useApiMutation({
    mutationFn: (values: SuppressionAddForm) => emailApi.addSuppression(values),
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

  const submitAdd = (values: SuppressionAddForm) => {
    addMutation.mutate({
      email: values.email.trim().toLowerCase(),
      reason: values.reason,
      source: values.source?.trim() || undefined,
    })
  }

  return { table, list, addForm, addMutation, columns, submitAdd }
}
