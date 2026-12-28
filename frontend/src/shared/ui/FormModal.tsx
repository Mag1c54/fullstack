import { Form, Modal } from 'antd'
import type { FormInstance } from 'antd'
import type { ReactNode } from 'react'

type FormModalProps<T extends object> = {
  open: boolean
  title: string
  form: FormInstance<T>
  onCancel: () => void
  onFinish: (values: T) => void
  confirmLoading?: boolean
  width?: number
  children: ReactNode
}

export function FormModal<T extends object>({
  open,
  title,
  form,
  onCancel,
  onFinish,
  confirmLoading,
  width,
  children,
}: FormModalProps<T>) {
  return (
    <Modal
      title={title}
      open={open}
      onCancel={() => {
        if (!confirmLoading) onCancel()
      }}
      onOk={() => form.submit()}
      confirmLoading={confirmLoading}
      closable={!confirmLoading}
      mask={{ closable: !confirmLoading }}
      keyboard={!confirmLoading}
      cancelButtonProps={{ disabled: confirmLoading }}
      destroyOnHidden
      width={width}
    >
      <Form<T> form={form} layout="vertical" onFinish={onFinish}>
        {children}
      </Form>
    </Modal>
  )
}
