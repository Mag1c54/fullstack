import { Button, Form, Input } from 'antd'
import { FilterBar, VersionedDataTable } from '@/shared/ui'
import { useOptOutsTab } from './use-opt-outs-tab'
import type { OptOutAddForm } from './use-opt-outs-tab'

export function OptOutsTab() {
  const { table, list, addForm, addMutation, columns, submitAdd } = useOptOutsTab()

  return (
    <>
      <FilterBar>
        <Form<OptOutAddForm> form={addForm} layout="inline" onFinish={submitAdd}>
          <Form.Item name="phone" rules={[{ required: true }]}>
            <Input placeholder="+79991234567" style={{ width: 200 }} />
          </Form.Item>
          <Form.Item name="source">
            <Input placeholder="source (admin)" style={{ width: 150 }} />
          </Form.Item>
          <Form.Item>
            <Button type="primary" htmlType="submit" loading={addMutation.isPending}>
              Add opt-out
            </Button>
          </Form.Item>
        </Form>
      </FilterBar>

      <VersionedDataTable query={list.query} table={table} columns={columns} />
    </>
  )
}
