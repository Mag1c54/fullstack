import { Form, Input, Switch } from 'antd'
import type { FormInstance } from 'antd'
import { FormModal } from '@/shared/ui'
import type { Department } from '@/shared/types/api'

export type DepartmentFormValues = {
  name: string
  description?: string
  isActive?: boolean
}

type DepartmentFormModalProps = {
  open: boolean
  editing: Department | null
  form: FormInstance<DepartmentFormValues>
  loading?: boolean
  onCancel: () => void
  onSubmit: (values: DepartmentFormValues) => void
}

export function DepartmentFormModal({ open, editing, form, loading, onCancel, onSubmit }: DepartmentFormModalProps) {
  return (
    <FormModal
      open={open}
      title={editing ? `Edit department #${editing.id}` : 'Create department'}
      form={form}
      onCancel={onCancel}
      onFinish={onSubmit}
      confirmLoading={loading}
    >
      <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
        <Input />
      </Form.Item>
      <Form.Item name="description" label="Description" rules={[{ min: 2 }]}>
        <Input.TextArea rows={3} />
      </Form.Item>
      <Form.Item name="isActive" label="Active" valuePropName="checked">
        <Switch />
      </Form.Item>
    </FormModal>
  )
}
