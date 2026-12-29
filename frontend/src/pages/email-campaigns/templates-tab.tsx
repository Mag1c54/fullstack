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
        title={editor.editing ? 'Edit email template' : 'Create email template'}
        form={editor.form}
        onCancel={editor.close}
        confirmLoading={saveMutation.isPending}
        width={720}
        onFinish={submit}
      >
        <Form.Item name="code" label="Code" rules={[{ required: true, max: 100 }]}>
          <Input placeholder="otp_code" disabled={Boolean(editor.editing)} />
        </Form.Item>
        <Form.Item name="name" label="Name" rules={[{ required: true, max: 160 }]}>
          <Input placeholder="Код подтверждения" />
        </Form.Item>
        <Form.Item name="subject" label="Subject" rules={[{ required: true, max: 255 }]}>
          <Input placeholder="Ваш код: {{code}}" />
        </Form.Item>
        <Form.Item
          name="mjml"
          label="MJML source"
          extra="Compiled to responsive HTML when provided. Handlebars placeholders like {{code}} are supported."
        >
          <Input.TextArea rows={5} placeholder="<mjml><mj-body>...</mj-body></mjml>" />
        </Form.Item>
        <Form.Item name="html" label="HTML fallback" extra="Used directly when MJML is not provided.">
          <Input.TextArea rows={4} placeholder="<p>Ваш код: {{code}}</p>" />
        </Form.Item>
        <Form.Item name="isActive" label="Active" valuePropName="checked">
          <Switch />
        </Form.Item>
      </FormModal>
    </>
  )
}
