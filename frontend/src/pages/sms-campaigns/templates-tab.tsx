import { Button, Form, Input, Switch } from 'antd'
import { FilterBar, FormModal, VersionedDataTable } from '@/shared/ui'
import { useTemplatesTab } from './use-templates-tab'

export function TemplatesTab() {
  const { table, editor, list, saveMutation, columns, openCreate, submit } = useTemplatesTab()

  return (
    <>
      <FilterBar>
        <Button type="primary" onClick={openCreate}>
          Create template
        </Button>
      </FilterBar>

      <VersionedDataTable query={list.query} table={table} columns={columns} scrollX={1000} />

      <FormModal
        open={editor.open}
        title={editor.editing ? 'Edit SMS template' : 'Create SMS template'}
        form={editor.form}
        onCancel={editor.close}
        confirmLoading={saveMutation.isPending}
        width={640}
        onFinish={submit}
      >
        <Form.Item name="code" label="Code" rules={[{ required: true, max: 100 }]}>
          <Input placeholder="otp_code" disabled={Boolean(editor.editing)} />
        </Form.Item>
        <Form.Item name="name" label="Name" rules={[{ required: true, max: 160 }]}>
          <Input placeholder="Код подтверждения" />
        </Form.Item>
        <Form.Item
          name="text"
          label="Text"
          rules={[{ required: true, max: 1000 }]}
          extra="Handlebars placeholders like {{code}} are supported. Cyrillic/long texts are split into segments."
        >
          <Input.TextArea rows={4} placeholder="Ваш код: {{code}}" />
        </Form.Item>
        <Form.Item name="isActive" label="Active" valuePropName="checked">
          <Switch />
        </Form.Item>
      </FormModal>
    </>
  )
}
