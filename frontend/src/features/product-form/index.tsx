import { Form, Input, InputNumber, Select, Space, Switch } from 'antd'
import type { FormInstance } from 'antd'
import { PRODUCT_CATEGORY_OPTIONS } from '@/shared/lib/dictionaries'
import { FormModal } from '@/shared/ui'
import type { ProductCategory } from '@/shared/types'
import type { Product } from '@/shared/types/api'

export type ProductFormValues = {
  sku: string
  name: string
  description?: string
  price: number
  stock: number
  category: ProductCategory
  rating?: number
  isActive?: boolean
}

type ProductFormModalProps = {
  open: boolean
  editing: Product | null
  form: FormInstance<ProductFormValues>
  loading?: boolean
  onCancel: () => void
  onSubmit: (values: ProductFormValues) => void
}

export function ProductFormModal({ open, editing, form, loading, onCancel, onSubmit }: ProductFormModalProps) {
  return (
    <FormModal
      open={open}
      title={editing ? `Edit product #${editing.id}` : 'Create product'}
      form={form}
      onCancel={onCancel}
      onFinish={onSubmit}
      confirmLoading={loading}
      width={640}
    >
      <Form.Item
        name="sku"
        label="SKU"
        rules={[
          { required: true, min: 3 },
          { pattern: /^[A-Za-z0-9-]+$/, message: 'letters, digits, dashes' },
        ]}
      >
        <Input placeholder="ELEC-001" />
      </Form.Item>
      <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
        <Input />
      </Form.Item>
      <Form.Item name="description" label="Description" rules={[{ min: 5 }]}>
        <Input.TextArea rows={3} />
      </Form.Item>
      <Space size="middle" style={{ display: 'flex' }}>
        <Form.Item name="price" label="Price" rules={[{ required: true }]} style={{ flex: 1 }}>
          <InputNumber min={0.01} step={0.01} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="stock" label="Stock" rules={[{ required: true }]} style={{ flex: 1 }}>
          <InputNumber min={0} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="rating" label="Rating" style={{ flex: 1 }}>
          <InputNumber min={0} max={5} step={0.1} style={{ width: '100%' }} />
        </Form.Item>
      </Space>
      <Form.Item name="category" label="Category" rules={[{ required: true }]}>
        <Select options={PRODUCT_CATEGORY_OPTIONS} />
      </Form.Item>
      <Form.Item name="isActive" label="Active" valuePropName="checked">
        <Switch />
      </Form.Item>
    </FormModal>
  )
}
