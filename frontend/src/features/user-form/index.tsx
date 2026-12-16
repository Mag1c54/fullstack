import { Form, Input, Select, Switch } from 'antd'
import type { FormInstance } from 'antd'
import { USER_ROLE_OPTIONS } from '@/shared/lib/dictionaries'
import { FormModal } from '@/shared/ui'
import type { User, UserRole } from '@/shared/types/api'

export type UserFormValues = {
  name: string
  email: string
  password?: string
  role?: UserRole
  isActive?: boolean
}

type UserFormModalProps = {
  open: boolean
  editing: User | null
  form: FormInstance<UserFormValues>
  loading?: boolean
  onCancel: () => void
  onSubmit: (values: UserFormValues) => void
}

export function UserFormModal({ open, editing, form, loading, onCancel, onSubmit }: UserFormModalProps) {
  return (
    <FormModal
      open={open}
      title={editing ? `Edit user #${editing.id}` : 'Create user'}
      form={form}
      onCancel={onCancel}
      onFinish={onSubmit}
      confirmLoading={loading}
    >
      <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
        <Input />
      </Form.Item>
      <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]}>
        <Input />
      </Form.Item>
      <Form.Item
        name="password"
        label={editing ? 'New password (optional)' : 'Password'}
        rules={editing ? [{ min: 8 }] : [{ required: true, min: 8 }]}
        extra="Min 8 chars with uppercase, lowercase and a digit."
      >
        <Input.Password autoComplete="new-password" />
      </Form.Item>
      <Form.Item name="role" label="Role">
        <Select options={USER_ROLE_OPTIONS} />
      </Form.Item>
      {editing && (
        <Form.Item name="isActive" label="Active" valuePropName="checked">
          <Switch />
        </Form.Item>
      )}
    </FormModal>
  )
}
