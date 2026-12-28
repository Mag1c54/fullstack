import { useQuery } from '@tanstack/react-query'
import { Button, Form, Input, Popconfirm, Space, Switch } from 'antd'
import type { TableProps } from 'antd'
import { smsApi } from '@/shared/api/endpoints'
import { useApiMutation, useEditorModal, useTableState } from '@/shared/hooks'
import { formatDate } from '@/shared/lib/utils'
import { BooleanTag, DataTable, FilterBar, FormModal } from '@/shared/ui'
import type { CreateSmsTemplatePayload, SmsTemplate } from '@/shared/types/api'

type TemplateForm = {
  code: string
  name: string
  text: string
  isActive: boolean
}

export function TemplatesTab() {
  const table = useTableState('createdAt', 10)
  const editor = useEditorModal<TemplateForm, SmsTemplate>()

  const params = { page: table.page, limit: table.limit }
  const listQuery = useQuery({
    queryKey: ['sms', 'templates', params],
    queryFn: () => smsApi.listTemplates(params),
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

  return (
    <>
      <FilterBar>
        <Button type="primary" onClick={() => editor.openCreate({ isActive: true })}>
          Create template
        </Button>
      </FilterBar>

      <DataTable
        columns={columns}
        dataSource={listQuery.data?.data ?? []}
        loading={listQuery.isLoading || listQuery.isFetching}
        error={listQuery.error}
        onRetry={() => void listQuery.refetch()}
        scrollX={1000}
        pagination={{ ...table.pagination, total: listQuery.data?.meta.total ?? 0 }}
      />

      <FormModal<TemplateForm>
        open={editor.open}
        title={editor.editing ? 'Edit SMS template' : 'Create SMS template'}
        form={editor.form}
        onCancel={editor.close}
        confirmLoading={saveMutation.isPending}
        width={640}
        onFinish={(values) => {
          saveMutation.mutate({
            id: editor.editing?.id,
            payload: {
              code: values.code.trim(),
              name: values.name.trim(),
              text: values.text.trim(),
              isActive: values.isActive,
            },
          })
        }}
      >
        <Form.Item name="code" label="Code" rules={[{ required: true, max: 100 }]}>
          <Input placeholder="otp_code" disabled={Boolean(editor.editing)} />
        </Form.Item>
        <Form.Item name="name" label="Name" rules={[{ required: true, max: 160 }]}>
          <Input placeholder="Код подтверждения" />
        </Form.Item>
        <Form.Item
          name="text"
          label="Text"
          rules={[{ required: true, max: 1000 }]}
          extra="Handlebars placeholders like {{code}} are supported. Cyrillic/long texts are split into segments."
        >
          <Input.TextArea rows={4} placeholder="Ваш код: {{code}}" />
        </Form.Item>
        <Form.Item name="isActive" label="Active" valuePropName="checked">
          <Switch />
        </Form.Item>
      </FormModal>
    </>
  )
}
