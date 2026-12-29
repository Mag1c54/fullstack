import { Alert, Button, DatePicker, Drawer, Form, Input, Modal, Select, Switch, Table } from 'antd'
import { USER_ROLE_OPTIONS } from '@/shared/lib/dictionaries'
import { getErrorMessage } from '@/shared/lib/utils'
import { FilterBar, FormModal, VersionedDataTable } from '@/shared/ui'
import type { SmsMessage } from '@/shared/types/api'
import { useCampaignsTab } from './use-campaigns-tab'
import type { CampaignForm, TestForm } from './use-campaigns-tab'

export function CampaignsTab() {
  const {
    table,
    editor,
    list,
    templatesQuery,
    messagesQuery,
    createMutation,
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
        title="Create SMS campaign"
        form={editor.form}
        onCancel={editor.close}
        confirmLoading={createMutation.isPending}
        width={640}
        onFinish={submitCreate}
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
          if (!testMutation.isPending) closeTest()
        }}
        closable={!testMutation.isPending}
        mask={{ closable: !testMutation.isPending }}
        keyboard={!testMutation.isPending}
        footer={null}
        destroyOnHidden
      >
        <Form<TestForm> form={testForm} layout="vertical" onFinish={submitTest}>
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
        onClose={closeMessages}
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
