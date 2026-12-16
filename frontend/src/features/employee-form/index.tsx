import { Form, Input, InputNumber, Select, Space } from 'antd'
import type { FormInstance } from 'antd'
import { EMPLOYEE_STATUS_OPTIONS, type SelectOption } from '@/shared/lib/dictionaries'
import { FormModal } from '@/shared/ui'
import type { EmployeeStatus } from '@/shared/types'
import type { Employee } from '@/shared/types/api'

export type EmployeeFormValues = {
  name: string
  email: string
  position?: string
  salary?: number
  status?: EmployeeStatus
  departmentId?: number
}

type EmployeeFormModalProps = {
  open: boolean
  editing: Employee | null
  form: FormInstance<EmployeeFormValues>
  departmentOptions: SelectOption<number>[]
  loading?: boolean
  onCancel: () => void
  onSubmit: (values: EmployeeFormValues) => void
}

export function EmployeeFormModal({
  open,
  editing,
  form,
  departmentOptions,
  loading,
  onCancel,
  onSubmit,
}: EmployeeFormModalProps) {
  return (
    <FormModal
      open={open}
      title={editing ? `Edit employee #${editing.id}` : 'Create employee'}
      form={form}
      onCancel={onCancel}
      onFinish={onSubmit}
      confirmLoading={loading}
      width={600}
    >
      <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
        <Input />
      </Form.Item>
      <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]}>
        <Input />
      </Form.Item>
      <Form.Item name="position" label="Position">
        <Input />
      </Form.Item>
      <Space size="middle" style={{ display: 'flex' }}>
        <Form.Item name="salary" label="Salary" style={{ flex: 1 }}>
          <InputNumber min={0} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="status" label="Status" style={{ flex: 1 }}>
          <Select options={EMPLOYEE_STATUS_OPTIONS} />
        </Form.Item>
        <Form.Item name="departmentId" label="Department" style={{ flex: 1 }}>
          <Select allowClear options={departmentOptions} />
        </Form.Item>
      </Space>
    </FormModal>
  )
}
