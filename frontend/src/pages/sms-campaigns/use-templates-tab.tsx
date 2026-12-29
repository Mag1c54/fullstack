import { Button, Popconfirm, Space } from 'antd'
import type { TableProps } from 'antd'
import { smsApi } from '@/shared/api/endpoints'
import { useApiMutation, useEditorModal, useTableQuery, useTableState } from '@/shared/hooks'
import { formatDate } from '@/shared/lib/utils'
import { BooleanTag } from '@/shared/ui'
import type { CreateSmsTemplatePayload, SmsTemplate, SmsTemplateListResponse } from '@/shared/types/api'

type TemplateForm = {
  code: string
  name: string
  text: string
  isActive: boolean
}

export function useTemplatesTab() {
  const table = useTableState('createdAt', 10)
  const editor = useEditorModal<TemplateForm, SmsTemplate>()

  const list = useTableQuery<SmsTemplateListResponse, SmsTemplate>({
    table,
    includeSort: false,
    queryKey: (params) => ['sms', 'templates', params],
    queryFn: (params) => smsApi.listTemplates(params),
  })

  const saveMutation = useApiMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: CreateSmsTemplatePayload }) =>
      id ? smsApi.updateTemplate(id, payload) : smsApi.createTemplate(payload),
    successMessage: (_data, variables) => (variables.id ? 'Template updated' : 'Template created'),
    invalidateKeys: [['sms', 'templates']],
    onSuccess: editor.closeAfterSave,
  })

  const deleteMutation = useApiMutation({
    mutationFn: smsApi.removeTemplate,
    successMessage: 'Template deleted',
    invalidateKeys: [['sms', 'templates']],
  })

  const columns: TableProps<SmsTemplate>['columns'] = [
    { title: 'Code', dataIndex: 'code', width: 160 },
    { title: 'Name', dataIndex: 'name', width: 200 },
    { title: 'Text', dataIndex: 'text' },
    {
      title: 'Active',
      dataIndex: 'isActive',
      width: 90,
      render: (value: boolean) => <BooleanTag value={value} />,
    },
    {
      title: 'Updated',
      dataIndex: 'updatedAt',
      width: 180,
      render: (value: string) => formatDate(value),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 150,
      render: (_: unknown, record) => (
        <Space size="small">
          <Button
            size="small"
            onClick={() =>
              editor.openEdit(record, {
                code: record.code,
                name: record.name,
                text: record.text,
                isActive: record.isActive,
              })
            }
          >
            Edit
          </Button>
          <Popconfirm
            title="Delete template?"
            onConfirm={() => deleteMutation.mutate(record.id)}
            okText="Delete"
            cancelText="Cancel"
          >
            <Button size="small" danger>
              Delete
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  const submit = (values: TemplateForm) => {
    saveMutation.mutate({
      id: editor.editing?.id,
      payload: {
        code: values.code.trim(),
        name: values.name.trim(),
        text: values.text.trim(),
        isActive: values.isActive,
      },
    })
  }

  const openCreate = () => editor.openCreate({ isActive: true })

  return { table, editor, list, saveMutation, columns, openCreate, submit }
}
