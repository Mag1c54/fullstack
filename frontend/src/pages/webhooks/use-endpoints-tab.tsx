import { useState } from 'react'
import { Button, Popconfirm, Space, Tag, Typography } from 'antd'
import type { TableProps } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { webhooksApi } from '@/shared/api/endpoints'
import { useApiMutation, useEditorModal, useTableQuery, useTableState } from '@/shared/hooks'
import { formatDate } from '@/shared/lib/utils'
import { BooleanTag } from '@/shared/ui'
import type {
  CreateWebhookEndpointPayload,
  UpdateWebhookEndpointPayload,
  WebhookEndpoint,
  WebhookEndpointListResponse,
  WebhookEndpointSecret,
  WebhookEndpointWithSecret,
} from '@/shared/types/api'

export type EndpointForm = {
  url: string
  description?: string
  events: string[]
  isActive: boolean
}

export function useEndpointsTab() {
  const table = useTableState('createdAt', 10)
  const editor = useEditorModal<EndpointForm, WebhookEndpoint>()
  const [createdSecret, setCreatedSecret] = useState<WebhookEndpointWithSecret | null>(null)
  const [rotatedSecret, setRotatedSecret] = useState<WebhookEndpointSecret | null>(null)

  const list = useTableQuery<WebhookEndpointListResponse, WebhookEndpoint>({
    table,
    includeSort: false,
    queryKey: (params) => ['webhooks', 'endpoints', params],
    queryFn: (params) => webhooksApi.listEndpoints(params),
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

  const submit = (values: EndpointForm) => {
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
  }

  const openCreate = () => editor.openCreate({ events: [], isActive: true })

  return {
    table,
    editor,
    list,
    eventsQuery,
    catalog,
    createdSecret,
    rotatedSecret,
    createMutation,
    updateMutation,
    testMutation,
    rotateMutation,
    columns,
    submit,
    openCreate,
    closeCreatedSecret: () => setCreatedSecret(null),
    closeRotatedSecret: () => setRotatedSecret(null),
  }
}
