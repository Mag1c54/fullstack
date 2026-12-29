import { useState } from 'react'
import { Button, Form, Popconfirm, Space, Tag } from 'antd'
import type { TableProps } from 'antd'
import { useQuery } from '@tanstack/react-query'
import type { Dayjs } from 'dayjs'
import { emailApi } from '@/shared/api/endpoints'
import { useApiMutation, useEditorModal, useTableQuery, useTableState } from '@/shared/hooks'
import { STATUS_COLORS } from '@/shared/lib/dictionaries'
import { formatDate } from '@/shared/lib/utils'
import { StatusTag } from '@/shared/ui'
import type {
  CreateEmailCampaignPayload,
  EmailCampaign,
  EmailCampaignListResponse,
  EmailDelivery,
} from '@/shared/types/api'

export type CampaignForm = {
  name: string
  templateCode: string
  scheduledAt?: Dayjs | null
  roles?: string[]
  emails?: string[]
  activeOnly?: boolean
}

export type TestForm = { email: string }

export function useCampaignsTab() {
  const table = useTableState('createdAt', 10)
  const editor = useEditorModal<CampaignForm, EmailCampaign>()
  const [testCampaign, setTestCampaign] = useState<EmailCampaign | null>(null)
  const [testForm] = Form.useForm<TestForm>()
  const [deliveriesCampaign, setDeliveriesCampaign] = useState<EmailCampaign | null>(null)

  const list = useTableQuery<EmailCampaignListResponse, EmailCampaign>({
    table,
    includeSort: false,
    queryKey: (params) => ['email', 'campaigns', params],
    queryFn: (params) => emailApi.listCampaigns(params),
  })

  const templatesQuery = useQuery({
    queryKey: ['email', 'templates', 'options'],
    queryFn: () => emailApi.listTemplates({ page: 1, limit: 100 }),
  })

  const deliveriesQuery = useQuery({
    queryKey: ['email', 'deliveries', deliveriesCampaign?.id],
    queryFn: () => emailApi.deliveries(deliveriesCampaign?.id ?? '', { page: 1, limit: 100 }),
    enabled: deliveriesCampaign !== null,
  })

  const createMutation = useApiMutation({
    mutationFn: (payload: CreateEmailCampaignPayload) => emailApi.createCampaign(payload),
    successMessage: 'Campaign created',
    invalidateKeys: [['email', 'campaigns']],
    onSuccess: editor.closeAfterSave,
  })

  const deleteMutation = useApiMutation({
    mutationFn: emailApi.removeCampaign,
    successMessage: 'Campaign deleted',
    invalidateKeys: [['email', 'campaigns']],
  })

  const sendMutation = useApiMutation({
    mutationFn: emailApi.sendCampaign,
    successMessage: (campaign) => `Campaign status: ${campaign.status}`,
    invalidateKeys: [
      ['email', 'campaigns'],
      ['email', 'deliveries'],
    ],
  })

  const cancelMutation = useApiMutation({
    mutationFn: emailApi.cancelCampaign,
    successMessage: 'Campaign cancelled',
    invalidateKeys: [['email', 'campaigns']],
  })

  const testMutation = useApiMutation({
    mutationFn: ({ id, email }: { id: string; email: string }) => emailApi.testCampaign(id, email),
    successMessage: 'Test email sent',
    onSuccess: () => {
      setTestCampaign(null)
      testForm.resetFields()
    },
  })

  const templateOptions = (templatesQuery.data?.data ?? []).map((template) => ({
    value: template.code,
    label: `${template.code} — ${template.name}`,
  }))

  const columns: TableProps<EmailCampaign>['columns'] = [
    { title: 'Name', dataIndex: 'name', width: 200 },
    { title: 'Template', dataIndex: 'templateCode', width: 140 },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 120,
      render: (value: string) => <StatusTag value={value} colors={STATUS_COLORS.campaign} />,
    },
    {
      title: 'Audience',
      dataIndex: 'audienceFilter',
      width: 200,
      render: (value: EmailCampaign['audienceFilter']) =>
        value ? (
          <Space size={4} wrap>
            {value.roles?.map((role) => (
              <Tag key={role}>role: {role}</Tag>
            ))}
            {value.emails?.map((email) => (
              <Tag key={email}>{email}</Tag>
            ))}
            {value.activeOnly !== undefined && <Tag>activeOnly: {String(value.activeOnly)}</Tag>}
          </Space>
        ) : (
          'all users'
        ),
    },
    {
      title: 'Scheduled',
      dataIndex: 'scheduledAt',
      width: 170,
      render: (value: string | null) => (value ? formatDate(value) : '-'),
    },
    {
      title: 'Stats',
      dataIndex: 'stats',
      width: 180,
      render: (value: Record<string, number>) => (
        <Space size={4} wrap>
          {Object.entries(value ?? {}).map(([key, count]) => (
            <Tag key={key}>
              {key}: {count}
            </Tag>
          ))}
        </Space>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 300,
      render: (_: unknown, record) => {
        const sendable = record.status === 'draft' || record.status === 'scheduled'
        const cancelable = record.status === 'draft' || record.status === 'scheduled' || record.status === 'sending'
        return (
          <Space size="small" wrap>
            <Button
              size="small"
              onClick={() => {
                testForm.resetFields()
                setTestCampaign(record)
              }}
            >
              Test
            </Button>
            {sendable && (
              <Button
                size="small"
                type="primary"
                loading={sendMutation.isPending && sendMutation.variables === record.id}
                onClick={() => sendMutation.mutate(record.id)}
              >
                Send
              </Button>
            )}
            {cancelable && (
              <Button
                size="small"
                loading={cancelMutation.isPending && cancelMutation.variables === record.id}
                onClick={() => cancelMutation.mutate(record.id)}
              >
                Cancel
              </Button>
            )}
            <Button size="small" onClick={() => setDeliveriesCampaign(record)}>
              Deliveries
            </Button>
            <Popconfirm
              title="Delete campaign?"
              onConfirm={() => deleteMutation.mutate(record.id)}
              okText="Delete"
              cancelText="Cancel"
            >
              <Button size="small" danger>
                Delete
              </Button>
            </Popconfirm>
          </Space>
        )
      },
    },
  ]

  const deliveryColumns: TableProps<EmailDelivery>['columns'] = [
    { title: 'Recipient', dataIndex: 'recipientEmail' },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 120,
      render: (value: string) => <StatusTag value={value} colors={STATUS_COLORS.delivery} />,
    },
    { title: 'Attempts', dataIndex: 'attempts', width: 90 },
    { title: 'Error', dataIndex: 'error', render: (value: string | null) => value ?? '-' },
    {
      title: 'Updated',
      dataIndex: 'updatedAt',
      width: 170,
      render: (value: string) => formatDate(value),
    },
  ]

  const closeTest = () => {
    setTestCampaign(null)
    testForm.resetFields()
  }

  const submitCreate = (values: CampaignForm) => {
    const audienceFilter: NonNullable<CreateEmailCampaignPayload['audienceFilter']> = {}
    if (values.roles?.length) audienceFilter.roles = values.roles
    if (values.emails?.length) {
      audienceFilter.emails = values.emails.map((email) => email.trim()).filter(Boolean)
    }
    if (values.activeOnly !== undefined) audienceFilter.activeOnly = values.activeOnly
    createMutation.mutate({
      name: values.name.trim(),
      templateCode: values.templateCode,
      scheduledAt: values.scheduledAt ? values.scheduledAt.toISOString() : undefined,
      audienceFilter: Object.keys(audienceFilter).length > 0 ? audienceFilter : undefined,
    })
  }

  const submitTest = (values: TestForm) => {
    if (!testCampaign) return
    testMutation.mutate({ id: testCampaign.id, email: values.email.trim() })
  }

  const openCreate = () => editor.openCreate({ activeOnly: true })

  const closeDeliveries = () => setDeliveriesCampaign(null)

  return {
    table,
    editor,
    list,
    templatesQuery,
    deliveriesQuery,
    createMutation,
    sendMutation,
    cancelMutation,
    testMutation,
    templateOptions,
    columns,
    deliveryColumns,
    testCampaign,
    testForm,
    deliveriesCampaign,
    openCreate,
    closeTest,
    submitCreate,
    submitTest,
    closeDeliveries,
  }
}
