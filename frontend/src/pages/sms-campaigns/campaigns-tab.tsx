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
import { smsApi } from '@/shared/api/endpoints'
import { useApiMutation, useEditorModal, useTableState } from '@/shared/hooks'
import { STATUS_COLORS, USER_ROLE_OPTIONS } from '@/shared/lib/dictionaries'
import { formatDate, getErrorMessage } from '@/shared/lib/utils'
import { DataTable, FilterBar, FormModal, StatusTag } from '@/shared/ui'
import type { CreateSmsCampaignPayload, SmsCampaign, SmsMessage } from '@/shared/types/api'

type CampaignForm = {
  name: string
  templateCode: string
  scheduledAt?: Dayjs | null
  roles?: string[]
  phones?: string[]
  activeOnly?: boolean
}

type TestForm = { phone: string }

export function CampaignsTab() {
  const table = useTableState('createdAt', 10)
  const editor = useEditorModal<CampaignForm, SmsCampaign>()
  const [testCampaign, setTestCampaign] = useState<SmsCampaign | null>(null)
  const [testForm] = Form.useForm<TestForm>()
  const [messagesCampaign, setMessagesCampaign] = useState<SmsCampaign | null>(null)

  const params = { page: table.page, limit: table.limit }
  const listQuery = useQuery({
    queryKey: ['sms', 'campaigns', params],
    queryFn: () => smsApi.listCampaigns(params),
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
        title="Create SMS campaign"
        form={editor.form}
        onCancel={editor.close}
        confirmLoading={createMutation.isPending}
        width={640}
        onFinish={(values) => {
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
        }}
      >
        <Form.Item name="name" label="Name" rules={[{ required: true, max: 180 }]}>
          <Input placeholder="Напоминание об оплате" />
        </Form.Item>
        <Form.Item name="templateCode" label="Template" rules={[{ required: true }]}>
          <Select
            showSearch
            options={templateOptions}
            placeholder="Select SMS template"
            loading={templatesQuery.isLoading}
          />
        </Form.Item>
        <Form.Item name="scheduledAt" label="Scheduled at (optional)">
          <DatePicker showTime style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="roles" label="Audience roles">
          <Select mode="multiple" allowClear options={USER_ROLE_OPTIONS} placeholder="All roles" />
        </Form.Item>
        <Form.Item name="phones" label="Specific phones">
          <Select mode="tags" tokenSeparators={[',', ' ']} placeholder="+79991234567" open={false} />
        </Form.Item>
        <Form.Item name="activeOnly" label="Active users only" valuePropName="checked">
          <Switch />
        </Form.Item>
      </FormModal>

      <Modal
        title={testCampaign ? `Send test SMS: ${testCampaign.name}` : 'Send test SMS'}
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
            testMutation.mutate({ id: testCampaign.id, phone: values.phone.trim() })
          }}
        >
          <Form.Item name="phone" label="Recipient phone" rules={[{ required: true }]}>
            <Input placeholder="+79991234567" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={testMutation.isPending}>
            Send test
          </Button>
        </Form>
      </Modal>

      <Drawer
        title={messagesCampaign ? `Messages: ${messagesCampaign.name}` : 'Messages'}
        open={messagesCampaign !== null}
        onClose={() => setMessagesCampaign(null)}
        size={820}
      >
        {messagesQuery.isError && (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 16 }}
            message="Failed to load messages"
            description={getErrorMessage(messagesQuery.error)}
            action={
              <Button size="small" onClick={() => void messagesQuery.refetch()}>
                Retry
              </Button>
            }
          />
        )}
        <Table<SmsMessage>
          rowKey="id"
          size="small"
          pagination={false}
          loading={messagesQuery.isLoading || messagesQuery.isFetching}
          dataSource={messagesQuery.data?.data ?? []}
          columns={messageColumns}
          scroll={{ x: 760 }}
        />
      </Drawer>
    </>
  )
}
