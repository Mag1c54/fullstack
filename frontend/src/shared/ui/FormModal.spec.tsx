import { Form, Input } from 'antd'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FormModal } from './FormModal'

type Values = { name: string }

function TestModal({
  open = true,
  confirmLoading = false,
  onCancel,
  onFinish = vi.fn(),
}: {
  open?: boolean
  confirmLoading?: boolean
  onCancel: () => void
  onFinish?: (values: Values) => void
}) {
  const [form] = Form.useForm<Values>()
  return (
    <FormModal<Values>
      open={open}
      title="Test modal"
      form={form}
      onCancel={onCancel}
      onFinish={onFinish}
      confirmLoading={confirmLoading}
    >
      <Form.Item name="name" label="Name">
        <Input />
      </Form.Item>
    </FormModal>
  )
}

describe('FormModal', () => {
  it('calls onCancel when not saving', async () => {
    const onCancel = vi.fn()
    const user = userEvent.setup()

    render(<TestModal onCancel={onCancel} />)

    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('blocks closing while a save is pending', async () => {
    const onCancel = vi.fn()
    const user = userEvent.setup()
    const { rerender } = render(<TestModal onCancel={onCancel} />)

    await screen.findByRole('button', { name: 'Cancel' })
    rerender(<TestModal confirmLoading onCancel={onCancel} />)

    const cancelButton = screen.getByRole('button', { name: 'Cancel' })
    expect(cancelButton).toBeDisabled()
    await user.click(cancelButton)
    expect(onCancel).not.toHaveBeenCalled()
    expect(document.querySelector('.ant-modal-close')).toBeNull()
  })
})
