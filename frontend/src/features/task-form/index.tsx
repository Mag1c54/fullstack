import { Form, Input, Select, Space } from 'antd'
import type { FormInstance } from 'antd'
import { TASK_STATUS_OPTIONS, type SelectOption } from '@/shared/lib/dictionaries'
import { FormModal } from '@/shared/ui'
import type { TaskStatus } from '@/shared/types'
import type { Task } from '@/shared/types/api'

export type TaskFormValues = {
  title: string
  description?: string
  status?: TaskStatus
  assignedEmployeeId?: number
}

type TaskFormModalProps = {
  open: boolean
  editing: Task | null
  form: FormInstance<TaskFormValues>
  employeeOptions: SelectOption<number>[]
  loading?: boolean
  onCancel: () => void
  onSubmit: (values: TaskFormValues) => void
}

export function TaskFormModal({
  open,
  editing,
  form,
  employeeOptions,
  loading,
  onCancel,
  onSubmit,
}: TaskFormModalProps) {
  return (
    <FormModal
      open={open}
      title={editing ? `Edit task #${editing.id}` : 'Create task'}
      form={form}
      onCancel={onCancel}
      onFinish={onSubmit}
      confirmLoading={loading}
      width={560}
    >
      <Form.Item name="title" label="Title" rules={[{ required: true, min: 2 }]}>
        <Input />
      </Form.Item>
      <Form.Item name="description" label="Description">
        <Input.TextArea rows={3} />
      </Form.Item>
      <Space size="middle" style={{ display: 'flex' }}>
        <Form.Item name="status" label="Status" style={{ flex: 1 }}>
          <Select options={TASK_STATUS_OPTIONS} />
        </Form.Item>
        <Form.Item name="assignedEmployeeId" label="Assignee" style={{ flex: 2 }}>
          <Select allowClear options={employeeOptions} />
        </Form.Item>
      </Space>
    </FormModal>
  )
}
