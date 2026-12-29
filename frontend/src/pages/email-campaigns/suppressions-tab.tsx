import { Button, Form, Input, Select } from 'antd'
import { FilterBar, VersionedDataTable } from '@/shared/ui'
import { SUPPRESSION_REASON_OPTIONS, useSuppressionsTab } from './use-suppressions-tab'
import type { SuppressionAddForm } from './use-suppressions-tab'

export function SuppressionsTab() {
  const { table, list, addForm, addMutation, columns, submitAdd } = useSuppressionsTab()

  return (
    <>
      <FilterBar>
        <Form<SuppressionAddForm>
          form={addForm}
          layout="inline"
          onFinish={submitAdd}
          initialValues={{ reason: 'unsubscribed' }}
        >
          <Form.Item name="email" rules={[{ required: true }, { type: 'email' }]}>
            <Input placeholder="user@example.com" style={{ width: 240 }} />
          </Form.Item>
          <Form.Item name="reason">
            <Select options={SUPPRESSION_REASON_OPTIONS} style={{ width: 150 }} />
          </Form.Item>
          <Form.Item name="source">
            <Input placeholder="source (admin)" style={{ width: 150 }} />
          </Form.Item>
          <Form.Item>
            <Button type="primary" htmlType="submit" loading={addMutation.isPending}>
              Add suppression
            </Button>
          </Form.Item>
        </Form>
      </FilterBar>

      <VersionedDataTable query={list.query} table={table} columns={columns} />
    </>
  )
}
