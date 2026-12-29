import { useState } from 'react'
import { Button, Form, Popconfirm, Space, Tag } from 'antd'
import type { TableProps } from 'antd'
import { useQuery } from '@tanstack/react-query'
import type { Dayjs } from 'dayjs'
import { smsApi } from '@/shared/api/endpoints'
import { useApiMutation, useEditorModal, useTableQuery, useTableState } from '@/shared/hooks'
import { STATUS_COLORS } from '@/shared/lib/dictionaries'
import { formatDate } from '@/shared/lib/utils'
import { StatusTag } from '@/shared/ui'
import type { CreateSmsCampaignPayload, SmsCampaign, SmsCampaignListResponse, SmsMessage } from '@/shared/types/api'

export type CampaignForm = {
  name: string
  templateCode: string
  scheduledAt?: Dayjs | null
  roles?: string[]
  phones?: string[]
  activeOnly?: boolean
}

export type TestForm = { phone: string }

export function useCampaignsTab() {
  const table = useTableState('createdAt', 10)
  const editor = useEditorModal<CampaignForm, SmsCampaign>()
  const [testCampaign, setTestCampaign] = useState<SmsCampaign | null>(null)
  const [testForm] = Form.useForm<TestForm>()
  const [messagesCampaign, setMessagesCampaign] = useState<SmsCampaign | null>(null)

  const list = useTableQuery<SmsCampaignListResponse, SmsCampaign>({
    table,
    includeSort: false,
    queryKey: (params) => ['sms', 'campaigns', params],
    queryFn: (params) => smsApi.listCampaigns(params),
  })

  const templatesQuery = useQuery({
    queryKey: ['sms', 'templates', 'options'],
    queryFn: () => smsApi.listTemplates({ page: 1, limit: 100 }),
  })

  const messagesQuery = useQuery({
    queryKey: ['sms', 'campaign-messages', messagesCampaign?.id],
    queryFn: () => smsApi.campaignMessages(messagesCampaign?.id ?? '', { page: 1, limit: 100 }),
    enabled: messagesCampaign !== null,
  })

  const createMutation = useApiMutation({
    mutationFn: (payload: CreateSmsCampaignPayload) => smsApi.createCampaign(payload),
    successMessage: 'Campaign created',
    invalidateKeys: [['sms', 'campaigns']],
    onSuccess: editor.closeAfterSave,
  })

  const deleteMutation = useApiMutation({
    mutationFn: smsApi.removeCampaign,
    successMessage: 'Campaign deleted',
    invalidateKeys: [['sms', 'campaigns']],
  })

  const sendMutation = useApiMutation({
    mutationFn: smsApi.sendCampaign,
    successMessage: 'Campaign queued',
    invalidateKeys: [
      ['sms', 'campaigns'],
      ['sms', 'campaign-messages'],
    ],
  })

  const cancelMutation = useApiMutation({
    mutationFn: smsApi.cancelCampaign,
    successMessage: 'Campaign cancelled',
    invalidateKeys: [['sms', 'campaigns']],
  })

  const testMutation = useApiMutation({
    mutationFn: ({ id, phone }: { id: string; phone: string }) => smsApi.testCampaign(id, phone),
    successMessage: 'Test SMS sent',
    onSuccess: () => {
      setTestCampaign(null)
      testForm.resetFields()
    },
  })

  const templateOptions = (templatesQuery.data?.data ?? []).map((template) => ({
    value: template.code,
    label: `${template.code} — ${template.name}`,
  }))

  const columns: TableProps<SmsCampaign>['columns'] = [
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
      render: (value: SmsCampaign['audienceFilter']) =>
        value ? (
          <Space size={4} wrap>
            {value.roles?.map((role) => (
              <Tag key={role}>role: {role}</Tag>
            ))}
            {value.phones?.map((phone) => (
              <Tag key={phone}>{phone}</Tag>
            ))}
            {value.activeOnly !== undefined && <Tag>activeOnly: {String(value.activeOnly)}</Tag>}
          </Space>
        ) : (
          'all users with phone'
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
      width: 320,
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
            <Button size="small" onClick={() => setMessagesCampaign(record)}>
              Messages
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

  const messageColumns: TableProps<SmsMessage>['columns'] = [
    { title: 'Phone', dataIndex: 'phone', width: 160 },
    { title: 'Text', dataIndex: 'text' },
    { title: 'Segments', dataIndex: 'segments', width: 90 },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 120,
      render: (value: string) => <StatusTag value={value} colors={STATUS_COLORS.delivery} />,
    },
    { title: 'Attempts', dataIndex: 'attempts', width: 90 },
    { title: 'Error', dataIndex: 'error', render: (value: string | null) => value ?? '-' },
  ]

  const closeTest = () => {
    setTestCampaign(null)
    testForm.resetFields()
  }

  const submitCreate = (values: CampaignForm) => {
    const audienceFilter: NonNullable<CreateSmsCampaignPayload['audienceFilter']> = {}
    if (values.roles?.length) audienceFilter.roles = values.roles
    if (values.phones?.length) {
      audienceFilter.phones = values.phones.map((phone) => phone.trim()).filter(Boolean)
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
    testMutation.mutate({ id: testCampaign.id, phone: values.phone.trim() })
  }

  const openCreate = () => editor.openCreate({ activeOnly: true })
  const closeMessages = () => setMessagesCampaign(null)

  return {
    table,
    editor,
    list,
    templatesQuery,
    messagesQuery,
    createMutation,
    sendMutation,
    cancelMutation,
    testMutation,
    templateOptions,
    columns,
    messageColumns,
    testCampaign,
    testForm,
    messagesCampaign,
    openCreate,
    closeTest,
    submitCreate,
    submitTest,
    closeMessages,
  }
}
