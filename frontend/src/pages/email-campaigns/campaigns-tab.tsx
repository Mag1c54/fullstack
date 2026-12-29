import { Alert, Button, DatePicker, Drawer, Form, Input, Modal, Select, Switch, Table } from 'antd'
import { USER_ROLE_OPTIONS } from '@/shared/lib/dictionaries'
import { getErrorMessage } from '@/shared/lib/utils'
import { FilterBar, FormModal, VersionedDataTable } from '@/shared/ui'
import type { EmailDelivery } from '@/shared/types/api'
import { useCampaignsTab } from './use-campaigns-tab'
import type { CampaignForm, TestForm } from './use-campaigns-tab'

export function CampaignsTab() {
  const {
    table,
    editor,
    list,
    templatesQuery,
    deliveriesQuery,
    createMutation,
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
  } = useCampaignsTab()

  return (
    <>
      <FilterBar>
        <Button type="primary" onClick={openCreate}>
          Create campaign
        </Button>
        <Button onClick={() => void templatesQuery.refetch()}>Reload templates</Button>
      </FilterBar>

      <VersionedDataTable query={list.query} table={table} columns={columns} scrollX={1400} />

      <FormModal<CampaignForm>
        open={editor.open}
        title="Create email campaign"
        form={editor.form}
        onCancel={editor.close}
        confirmLoading={createMutation.isPending}
        width={640}
        onFinish={submitCreate}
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
          if (!testMutation.isPending) closeTest()
        }}
        closable={!testMutation.isPending}
        mask={{ closable: !testMutation.isPending }}
        keyboard={!testMutation.isPending}
        footer={null}
        destroyOnHidden
      >
        <Form<TestForm> form={testForm} layout="vertical" onFinish={submitTest}>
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
        onClose={closeDeliveries}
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
