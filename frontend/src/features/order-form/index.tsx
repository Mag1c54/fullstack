import { Button, Form, Input, InputNumber, Space } from 'antd'
import type { FormInstance } from 'antd'
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons'
import { FormModal } from '@/shared/ui'

export type OrderFormValues = {
  shippingAddress: string
  notes?: string
  items: { productId: number; quantity: number }[]
}

type OrderFormModalProps = {
  open: boolean
  form: FormInstance<OrderFormValues>
  loading?: boolean
  onCancel: () => void
  onSubmit: (values: OrderFormValues) => void
}

export function OrderFormModal({ open, form, loading, onCancel, onSubmit }: OrderFormModalProps) {
  return (
    <FormModal
      open={open}
      title="Create order"
      form={form}
      onCancel={onCancel}
      onFinish={onSubmit}
      confirmLoading={loading}
      width={680}
    >
      <Form.Item name="shippingAddress" label="Shipping address" rules={[{ required: true, min: 5 }]}>
        <Input.TextArea rows={2} placeholder="221B Baker Street, London" />
      </Form.Item>
      <Form.Item name="notes" label="Notes">
        <Input.TextArea rows={2} />
      </Form.Item>
      <Form.List name="items">
        {(fields, { add, remove }) => (
          <>
            {fields.map((field) => (
              <Space key={field.key} align="baseline" style={{ display: 'flex' }}>
                <Form.Item
                  name={[field.name, 'productId']}
                  label={field.name === 0 ? 'Product ID' : undefined}
                  rules={[{ required: true }]}
                >
                  <InputNumber min={1} placeholder="1" />
                </Form.Item>
                <Form.Item
                  name={[field.name, 'quantity']}
                  label={field.name === 0 ? 'Quantity' : undefined}
                  rules={[{ required: true }]}
                >
                  <InputNumber min={1} max={100} placeholder="1" />
                </Form.Item>
                {fields.length > 1 && (
                  <MinusCircleOutlined onClick={() => remove(field.name)} style={{ color: '#ef4444' }} />
                )}
              </Space>
            ))}
            <Button type="dashed" block icon={<PlusOutlined />} onClick={() => add({ productId: 1, quantity: 1 })}>
              Add item
            </Button>
          </>
        )}
      </Form.List>
    </FormModal>
  )
}
