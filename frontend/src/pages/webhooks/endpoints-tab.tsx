import { Alert, Button, Form, Input, Modal, Select, Space, Switch, Typography } from 'antd'
import { formatDate } from '@/shared/lib/utils'
import { FilterBar, FormModal, VersionedDataTable } from '@/shared/ui'
import { useEndpointsTab } from './use-endpoints-tab'

export function EndpointsTab() {
  const {
    table,
    editor,
    list,
    eventsQuery,
    catalog,
    createdSecret,
    rotatedSecret,
    createMutation,
    updateMutation,
    columns,
    submit,
    openCreate,
    closeCreatedSecret,
    closeRotatedSecret,
  } = useEndpointsTab()

  return (
    <>
      <FilterBar>
        <Button type="primary" onClick={openCreate}>
          Create endpoint
        </Button>
      </FilterBar>

      <VersionedDataTable query={list.query} table={table} columns={columns} scrollX={1300} />

      <FormModal
        open={editor.open}
        title={editor.editing ? 'Edit webhook endpoint' : 'Create webhook endpoint'}
        form={editor.form}
        onCancel={editor.close}
        confirmLoading={createMutation.isPending || updateMutation.isPending}
        width={640}
        onFinish={submit}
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
        onCancel={closeCreatedSecret}
        footer={
          <Button type="primary" onClick={closeCreatedSecret}>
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
        onCancel={closeRotatedSecret}
        footer={
          <Button type="primary" onClick={closeRotatedSecret}>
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
