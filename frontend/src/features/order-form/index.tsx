import { Alert, Button, Form, Input, InputNumber, Select, Space } from 'antd'
import type { FormInstance } from 'antd'
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons'
import { getErrorMessage } from '@/shared/lib/utils'
import { FormModal } from '@/shared/ui'

export type OrderFormValues = {
  shippingAddress: string
  notes?: string
  items: { productId: number; quantity: number }[]
}

export type OrderProductOption = {
  value: number
  label: string
  disabled?: boolean
}

type OrderFormModalProps = {
  open: boolean
  form: FormInstance<OrderFormValues>
  productOptions: OrderProductOption[]
  productsLoading?: boolean
  productsError?: unknown
  onRetryProducts?: () => void
  loading?: boolean
  onCancel: () => void
  onSubmit: (values: OrderFormValues) => void
}

export function OrderFormModal({
  open,
  form,
  productOptions,
  productsLoading,
  productsError,
  onRetryProducts,
  loading,
  onCancel,
  onSubmit,
}: OrderFormModalProps) {
  const productsUnavailable = !productsLoading && productOptions.length === 0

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
      {Boolean(productsError) && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="Failed to load products"
          description={getErrorMessage(productsError)}
          action={
            onRetryProducts ? (
              <Button size="small" onClick={onRetryProducts}>
                Retry
              </Button>
            ) : undefined
          }
        />
      )}
      <Form.List name="items">
        {(fields, { add, remove }) => (
          <>
            {fields.map((field) => (
              <Space key={field.key} align="baseline" style={{ display: 'flex' }}>
                <Form.Item
                  name={[field.name, 'productId']}
                  label={field.name === 0 ? 'Product' : undefined}
                  rules={[{ required: true, message: 'Select a product' }]}
                >
                  <Select
                    showSearch
                    optionFilterProp="label"
                    placeholder="Select product"
                    style={{ width: 320 }}
                    options={productOptions}
                    loading={productsLoading}
                    disabled={productsUnavailable}
                  />
                </Form.Item>
                <Form.Item
                  name={[field.name, 'quantity']}
                  label={field.name === 0 ? 'Quantity' : undefined}
                  rules={[{ required: true, message: 'Enter quantity' }]}
                >
                  <InputNumber min={1} max={100} placeholder="1" style={{ width: 110 }} />
                </Form.Item>
                {fields.length > 1 && (
                  <Button
                    type="text"
                    danger
                    aria-label={`Remove item ${field.name + 1}`}
                    icon={<MinusCircleOutlined />}
                    onClick={() => remove(field.name)}
                  />
                )}
              </Space>
            ))}
            <Button
              type="dashed"
              block
              icon={<PlusOutlined />}
              disabled={productsUnavailable}
              onClick={() => add({ quantity: 1 })}
            >
              Add item
            </Button>
          </>
        )}
      </Form.List>
    </FormModal>
  )
}
