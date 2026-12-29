import { Button, Form, Input, Select, Switch } from 'antd'
import { REPORT_FORMAT_OPTIONS } from '@/shared/lib/dictionaries'
import { FilterBar, FormModal, VersionedDataTable } from '@/shared/ui'
import { useSchedulesTab } from './use-schedules-tab'

export function SchedulesTab() {
  const { table, editor, list, saveMutation, typeOptions, columns, openCreate, submit } = useSchedulesTab()

  return (
    <>
      <FilterBar>
        <Button type="primary" onClick={openCreate}>
          Create schedule
        </Button>
      </FilterBar>

      <VersionedDataTable query={list.query} table={table} columns={columns} scrollX={1300} />

      <FormModal
        open={editor.open}
        title={editor.editing ? 'Edit report schedule' : 'Create report schedule'}
        form={editor.form}
        onCancel={editor.close}
        confirmLoading={saveMutation.isPending}
        width={620}
        onFinish={submit}
      >
        <Form.Item name="type" label="Report type" rules={[{ required: true }]}>
          <Select options={typeOptions} />
        </Form.Item>
        <Form.Item name="format" label="Format" rules={[{ required: true }]}>
          <Select options={REPORT_FORMAT_OPTIONS} />
        </Form.Item>
        <Form.Item
          name="cron"
          label="Cron expression (UTC)"
          rules={[{ required: true, max: 120 }]}
          extra="Standard 5/6-field cron, e.g. 0 9 * * 1 — every Monday at 09:00 UTC."
        >
          <Input placeholder="0 9 * * 1" />
        </Form.Item>
        <Form.Item name="recipients" label="Email recipients">
          <Select mode="tags" tokenSeparators={[',', ' ']} placeholder="admin@example.com" open={false} />
        </Form.Item>
        <Form.Item name="enabled" label="Enabled" valuePropName="checked">
          <Switch />
        </Form.Item>
      </FormModal>
    </>
  )
}
