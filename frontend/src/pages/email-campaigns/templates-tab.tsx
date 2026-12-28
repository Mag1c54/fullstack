import { useQuery } from '@tanstack/react-query'
import { Button, Form, Input, Popconfirm, Space, Switch } from 'antd'
import type { TableProps } from 'antd'
import { emailApi } from '@/shared/api/endpoints'
import { useApiMutation, useEditorModal, useTableState } from '@/shared/hooks'
import { formatDate } from '@/shared/lib/utils'
import { BooleanTag, DataTable, FilterBar, FormModal } from '@/shared/ui'
import type { CreateEmailTemplatePayload, EmailTemplate } from '@/shared/types/api'

type TemplateForm = {
  code: string
  name: string
  subject: string
  mjml?: string
  html?: string
  isActive: boolean
}

export function TemplatesTab() {
  const table = useTableState('createdAt', 10)
  const editor = useEditorModal<TemplateForm, EmailTemplate>()

  const params = { page: table.page, limit: table.limit }
  const listQuery = useQuery({
    queryKey: ['email', 'templates', params],
    queryFn: () => emailApi.listTemplates(params),
  })

  const saveMutation = useApiMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: CreateEmailTemplatePayload }) =>
      id ? emailApi.updateTemplate(id, payload) : emailApi.createTemplate(payload),
    successMessage: (_data, variables) => (variables.id ? 'Template updated' : 'Template created'),
    invalidateKeys: [['email', 'templates']],
    onSuccess: editor.closeAfterSave,
  })

  const deleteMutation = useApiMutation({
    mutationFn: emailApi.removeTemplate,
    successMessage: 'Template deleted',
    invalidateKeys: [['email', 'templates']],
  })

  const openEdit = (template: EmailTemplate) => {
    editor.openEdit(template, {
      code: template.code,
      name: template.name,
      subject: template.subject,
      mjml: template.mjml ?? '',
      html: template.html,
      isActive: template.isActive,
    })
  }

  const columns: TableProps<EmailTemplate>['columns'] = [
    { title: 'Code', dataIndex: 'code', width: 160 },
    { title: 'Name', dataIndex: 'name', width: 220 },
    { title: 'Subject', dataIndex: 'subject' },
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
          <Button size="small" onClick={() => openEdit(record)}>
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
        title={editor.editing ? 'Edit email template' : 'Create email template'}
        form={editor.form}
        onCancel={editor.close}
        confirmLoading={saveMutation.isPending}
        width={720}
        onFinish={(values) => {
          const payload: CreateEmailTemplatePayload = {
            code: values.code.trim(),
            name: values.name.trim(),
            subject: values.subject.trim(),
            mjml: values.mjml?.trim() || undefined,
            html: values.html?.trim() || undefined,
            isActive: values.isActive,
          }
          saveMutation.mutate({ id: editor.editing?.id, payload })
        }}
      >
        <Form.Item name="code" label="Code" rules={[{ required: true, max: 100 }]}>
          <Input placeholder="otp_code" disabled={Boolean(editor.editing)} />
        </Form.Item>
        <Form.Item name="name" label="Name" rules={[{ required: true, max: 160 }]}>
          <Input placeholder="Код подтверждения" />
        </Form.Item>
        <Form.Item name="subject" label="Subject" rules={[{ required: true, max: 255 }]}>
          <Input placeholder="Ваш код: {{code}}" />
        </Form.Item>
        <Form.Item
          name="mjml"
          label="MJML source"
          extra="Compiled to responsive HTML when provided. Handlebars placeholders like {{code}} are supported."
        >
          <Input.TextArea rows={5} placeholder="<mjml><mj-body>...</mj-body></mjml>" />
        </Form.Item>
        <Form.Item name="html" label="HTML fallback" extra="Used directly when MJML is not provided.">
          <Input.TextArea rows={4} placeholder="<p>Ваш код: {{code}}</p>" />
        </Form.Item>
        <Form.Item name="isActive" label="Active" valuePropName="checked">
          <Switch />
        </Form.Item>
      </FormModal>
    </>
  )
}
