import { Button, Popconfirm, Space } from 'antd'
import type { TableProps } from 'antd'
import { emailApi } from '@/shared/api/endpoints'
import { useApiMutation, useEditorModal, useTableQuery, useTableState } from '@/shared/hooks'
import { formatDate } from '@/shared/lib/utils'
import { BooleanTag } from '@/shared/ui'
import type { CreateEmailTemplatePayload, EmailTemplate, EmailTemplateListResponse } from '@/shared/types/api'

type TemplateForm = {
  code: string
  name: string
  subject: string
  mjml?: string
  html?: string
  isActive: boolean
}

export function useTemplatesTab() {
  const table = useTableState('createdAt', 10)
  const editor = useEditorModal<TemplateForm, EmailTemplate>()

  const list = useTableQuery<EmailTemplateListResponse, EmailTemplate>({
    table,
    includeSort: false,
    queryKey: (params) => ['email', 'templates', params],
    queryFn: (params) => emailApi.listTemplates(params),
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

  const submit = (values: TemplateForm) => {
    const payload: CreateEmailTemplatePayload = {
      code: values.code.trim(),
      name: values.name.trim(),
      subject: values.subject.trim(),
      mjml: values.mjml?.trim() || undefined,
      html: values.html?.trim() || undefined,
      isActive: values.isActive,
    }
    saveMutation.mutate({ id: editor.editing?.id, payload })
  }

  const openCreate = () => editor.openCreate({ isActive: true })

  return {
    table,
    editor,
    list,
    saveMutation,
    columns,
    openCreate,
    submit,
  }
}
