import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Form, Input, Modal, Popconfirm, Select, Space, Switch, Tag, Typography } from 'antd'
import type { TableProps } from 'antd'
import { webhooksApi } from '@/shared/api/endpoints'
import { useApiMutation, useEditorModal, useTableState } from '@/shared/hooks'
import { formatDate } from '@/shared/lib/utils'
import { BooleanTag, DataTable, FilterBar, FormModal } from '@/shared/ui'
import type {
  CreateWebhookEndpointPayload,
  UpdateWebhookEndpointPayload,
  WebhookEndpoint,
  WebhookEndpointSecret,
  WebhookEndpointWithSecret,
} from '@/shared/types/api'

type EndpointForm = {
  url: string
  description?: string
  events: string[]
  isActive: boolean
}

export function EndpointsTab() {
  const table = useTableState('createdAt', 10)
  const editor = useEditorModal<EndpointForm, WebhookEndpoint>()
  const [createdSecret, setCreatedSecret] = useState<WebhookEndpointWithSecret | null>(null)
  const [rotatedSecret, setRotatedSecret] = useState<WebhookEndpointSecret | null>(null)

  const params = { page: table.page, limit: table.limit }
  const listQuery = useQuery({
    queryKey: ['webhooks', 'endpoints', params],
    queryFn: () => webhooksApi.listEndpoints(params),
  })

  const eventsQuery = useQuery({
    queryKey: ['webhooks', 'events'],
    queryFn: webhooksApi.events,
  })

  const catalog = eventsQuery.data?.catalog ?? []

  const createMutation = useApiMutation({
    mutationFn: (payload: CreateWebhookEndpointPayload) => webhooksApi.createEndpoint(payload),
    successMessage: 'Endpoint created — copy the secret now',
    invalidateKeys: [['webhooks', 'endpoints']],
    onSuccess: (data) => {
      editor.closeAfterSave()
      setCreatedSecret(data)
    },
  })

  const updateMutation = useApiMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateWebhookEndpointPayload }) =>
      webhooksApi.updateEndpoint(id, payload),
    successMessage: 'Endpoint updated',
    invalidateKeys: [['webhooks', 'endpoints']],
    onSuccess: editor.closeAfterSave,
  })

  const deleteMutation = useApiMutation({
    mutationFn: webhooksApi.removeEndpoint,
    successMessage: 'Endpoint deleted',
    invalidateKeys: [['webhooks', 'endpoints']],
  })

  const testMutation = useApiMutation({
    mutationFn: webhooksApi.testEndpoint,
    successMessage: (data) => `Test delivery queued (${data.status})`,
    invalidateKeys: [['webhooks', 'deliveries']],
  })

  const rotateMutation = useApiMutation({
    mutationFn: webhooksApi.rotateSecret,
    successMessage: 'Secret rotated — copy the new secret now',
    invalidateKeys: [['webhooks', 'endpoints']],
    onSuccess: (data) => setRotatedSecret(data),
  })

  const columns: TableProps<WebhookEndpoint>['columns'] = [
    {
      title: 'URL',
      dataIndex: 'url',
      render: (value: string, record) => (
        <Space direction="vertical" size={0}>
          <Typography.Text copyable>{value}</Typography.Text>
          {record.description && <Typography.Text type="secondary">{record.description}</Typography.Text>}
        </Space>
      ),
    },
    {
      title: 'Events',
      dataIndex: 'events',
      width: 260,
      render: (events: string[]) => (
        <Space size={4} wrap>
          {events.map((event) => (
            <Tag key={event}>{event}</Tag>
          ))}
        </Space>
      ),
    },
    {
      title: 'Active',
      dataIndex: 'isActive',
      width: 90,
      render: (value: boolean) => <BooleanTag value={value} />,
    },
    {
      title: 'Previous secret expires',
      dataIndex: 'previousSecretExpiresAt',
      width: 190,
      render: (value: string | null) => (value ? formatDate(value) : '-'),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 300,
      render: (_: unknown, record) => (
        <Space size="small" wrap>
          <Button
            size="small"
            onClick={() =>
              editor.openEdit(record, {
                url: record.url,
                description: record.description ?? '',
                events: record.events,
                isActive: record.isActive,
              })
            }
          >
            Edit
          </Button>
          <Button
            size="small"
            loading={testMutation.isPending && testMutation.variables === record.id}
            onClick={() => testMutation.mutate(record.id)}
          >
            Test
          </Button>
          <Popconfirm
            title="Rotate signing secret? The old secret stays valid until the overlap window ends."
            onConfirm={() => rotateMutation.mutate(record.id)}
            okText="Rotate"
            cancelText="Cancel"
          >
            <Button size="small" loading={rotateMutation.isPending && rotateMutation.variables === record.id}>
              Rotate secret
            </Button>
          </Popconfirm>
          <Popconfirm
            title="Delete endpoint?"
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
        <Button type="primary" onClick={() => editor.openCreate({ events: [], isActive: true })}>
          Create endpoint
        </Button>
      </FilterBar>

      <DataTable
        columns={columns}
        dataSource={listQuery.data?.data ?? []}
        loading={listQuery.isLoading || listQuery.isFetching}
        error={listQuery.error}
        onRetry={() => void listQuery.refetch()}
        scrollX={1300}
        pagination={{ ...table.pagination, total: listQuery.data?.meta.total ?? 0 }}
      />

      <FormModal<EndpointForm>
        open={editor.open}
        title={editor.editing ? 'Edit webhook endpoint' : 'Create webhook endpoint'}
        form={editor.form}
        onCancel={editor.close}
        confirmLoading={createMutation.isPending || updateMutation.isPending}
        width={640}
        onFinish={(values) => {
          const payload = {
            url: values.url.trim(),
            description: values.description?.trim() || undefined,
            events: values.events,
            isActive: values.isActive,
          }
          if (editor.editing) {
            updateMutation.mutate({ id: editor.editing.id, payload })
          } else {
            createMutation.mutate(payload)
          }
        }}
      >
        <Form.Item
          name="url"
          label="Endpoint URL"
          rules={[{ required: true }, { type: 'url', message: 'Enter a valid http(s) URL' }]}
          extra="Public http(s) URL. Private/loopback addresses are blocked by SSRF protection."
        >
          <Input placeholder="https://example.com/webhooks" />
        </Form.Item>
        <Form.Item name="description" label="Description">
          <Input placeholder="CRM integration" maxLength={255} />
        </Form.Item>
        <Form.Item name="events" label="Events" rules={[{ required: true, message: 'Select at least one event' }]}>
          <Select
            mode="multiple"
            options={catalog.map((event) => ({ value: event, label: event }))}
            placeholder="Select events"
            loading={eventsQuery.isLoading}
          />
        </Form.Item>
        <Form.Item name="isActive" label="Active" valuePropName="checked">
          <Switch />
        </Form.Item>
      </FormModal>

      <Modal
        title="Endpoint secret"
        open={createdSecret !== null}
        onCancel={() => setCreatedSecret(null)}
        footer={
          <Button type="primary" onClick={() => setCreatedSecret(null)}>
            I saved the secret
          </Button>
        }
        destroyOnHidden
      >
        {createdSecret && (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Alert
              type="warning"
              showIcon
              message="The secret is shown only once"
              description="Use it to verify the X-Webhook-Signature HMAC header on your receiver."
            />
            <Typography.Paragraph copyable={{ text: createdSecret.secret }} style={{ marginBottom: 0 }}>
              Secret: <Typography.Text code>{createdSecret.secret}</Typography.Text>
            </Typography.Paragraph>
            <Typography.Text type="secondary">Endpoint: {createdSecret.url}</Typography.Text>
          </Space>
        )}
      </Modal>

      <Modal
        title="New signing secret"
        open={rotatedSecret !== null}
        onCancel={() => setRotatedSecret(null)}
        footer={
          <Button type="primary" onClick={() => setRotatedSecret(null)}>
            I saved the secret
          </Button>
        }
        destroyOnHidden
      >
        {rotatedSecret && (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Alert
              type="warning"
              showIcon
              message="The secret is shown only once"
              description={`The previous secret remains valid until ${formatDate(rotatedSecret.previousSecretExpiresAt)}.`}
            />
            <Typography.Paragraph copyable={{ text: rotatedSecret.secret }} style={{ marginBottom: 0 }}>
              Secret: <Typography.Text code>{rotatedSecret.secret}</Typography.Text>
            </Typography.Paragraph>
          </Space>
        )}
      </Modal>
    </>
  )
}
