import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Alert,
  Button,
  DatePicker,
  Drawer,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tag,
} from 'antd'
import type { TableProps } from 'antd'
import type { Dayjs } from 'dayjs'
import { emailApi } from '@/shared/api/endpoints'
import { useApiMutation, useEditorModal, useTableState } from '@/shared/hooks'
import { STATUS_COLORS, USER_ROLE_OPTIONS } from '@/shared/lib/dictionaries'
import { formatDate, getErrorMessage } from '@/shared/lib/utils'
import { DataTable, FilterBar, FormModal, StatusTag } from '@/shared/ui'
import type { CreateEmailCampaignPayload, EmailCampaign, EmailDelivery } from '@/shared/types/api'

type CampaignForm = {
  name: string
  templateCode: string
  scheduledAt?: Dayjs | null
  roles?: string[]
  emails?: string[]
  activeOnly?: boolean
}

type TestForm = { email: string }

export function CampaignsTab() {
  const table = useTableState('createdAt', 10)
  const editor = useEditorModal<CampaignForm, EmailCampaign>()
  const [testCampaign, setTestCampaign] = useState<EmailCampaign | null>(null)
  const [testForm] = Form.useForm<TestForm>()
  const [deliveriesCampaign, setDeliveriesCampaign] = useState<EmailCampaign | null>(null)

  const params = { page: table.page, limit: table.limit }
  const listQuery = useQuery({
    queryKey: ['email', 'campaigns', params],
    queryFn: () => emailApi.listCampaigns(params),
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

  return (
    <>
      <FilterBar>
        <Button type="primary" onClick={() => editor.openCreate({ activeOnly: true })}>
          Create campaign
        </Button>
        <Button onClick={() => void templatesQuery.refetch()}>Reload templates</Button>
      </FilterBar>

      <DataTable
        columns={columns}
        dataSource={listQuery.data?.data ?? []}
        loading={listQuery.isLoading || listQuery.isFetching}
        error={listQuery.error}
        onRetry={() => void listQuery.refetch()}
        scrollX={1400}
        pagination={{ ...table.pagination, total: listQuery.data?.meta.total ?? 0 }}
      />

      <FormModal<CampaignForm>
        open={editor.open}
        title="Create email campaign"
        form={editor.form}
        onCancel={editor.close}
        confirmLoading={createMutation.isPending}
        width={640}
        onFinish={(values) => {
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
        }}
      >
        <Form.Item name="name" label="Name" rules={[{ required: true, max: 180 }]}>
          <Input placeholder="Ноябрьская рассылка" />
        </Form.Item>
        <Form.Item name="templateCode" label="Template" rules={[{ required: true }]}>
          <Select
            showSearch
            options={templateOptions}
            placeholder="Select email template"
            loading={templatesQuery.isLoading}
          />
        </Form.Item>
        <Form.Item name="scheduledAt" label="Scheduled at (optional)">
          <DatePicker showTime style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="roles" label="Audience roles">
          <Select mode="multiple" allowClear options={USER_ROLE_OPTIONS} placeholder="All roles" />
        </Form.Item>
        <Form.Item name="emails" label="Specific emails">
          <Select mode="tags" tokenSeparators={[',', ' ']} placeholder="user@example.com" open={false} />
        </Form.Item>
        <Form.Item name="activeOnly" label="Active users only" valuePropName="checked">
          <Switch />
        </Form.Item>
      </FormModal>

      <Modal
        title={testCampaign ? `Send test email: ${testCampaign.name}` : 'Send test email'}
        open={testCampaign !== null}
        onCancel={() => {
          if (testMutation.isPending) return
          setTestCampaign(null)
          testForm.resetFields()
        }}
        closable={!testMutation.isPending}
        mask={{ closable: !testMutation.isPending }}
        keyboard={!testMutation.isPending}
        footer={null}
        destroyOnHidden
      >
        <Form<TestForm>
          form={testForm}
          layout="vertical"
          onFinish={(values) => {
            if (!testCampaign) return
            testMutation.mutate({ id: testCampaign.id, email: values.email.trim() })
          }}
        >
          <Form.Item name="email" label="Recipient email" rules={[{ required: true }, { type: 'email' }]}>
            <Input placeholder="test@example.com" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={testMutation.isPending}>
            Send test
          </Button>
        </Form>
      </Modal>

      <Drawer
        title={deliveriesCampaign ? `Deliveries: ${deliveriesCampaign.name}` : 'Deliveries'}
        open={deliveriesCampaign !== null}
        onClose={() => setDeliveriesCampaign(null)}
        size={760}
      >
        {deliveriesQuery.isError && (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 16 }}
            message="Failed to load deliveries"
            description={getErrorMessage(deliveriesQuery.error)}
            action={
              <Button size="small" onClick={() => void deliveriesQuery.refetch()}>
                Retry
              </Button>
            }
          />
        )}
        <Table<EmailDelivery>
          rowKey="id"
          size="small"
          pagination={false}
          loading={deliveriesQuery.isLoading || deliveriesQuery.isFetching}
          dataSource={deliveriesQuery.data?.data ?? []}
          columns={deliveryColumns}
          scroll={{ x: 560 }}
        />
      </Drawer>
    </>
  )
}
