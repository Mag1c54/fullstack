import { Form } from 'antd'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { OrderFormModal } from './index'
import type { OrderFormValues, OrderProductOption } from './index'

type Overrides = {
  productOptions: OrderProductOption[]
  productsLoading: boolean
  productsError: unknown
  onRetryProducts: () => void
}

function renderOrderForm(overrides: Partial<Overrides> = {}) {
  function Harness() {
    const [form] = Form.useForm<OrderFormValues>()
    return (
      <OrderFormModal
        open
        form={form}
        productOptions={[{ value: 1, label: 'Widget — $10.00 (stock: 5)' }]}
        onCancel={vi.fn()}
        onSubmit={vi.fn()}
        {...overrides}
      />
    )
  }

  return render(<Harness />)
}

describe('OrderFormModal', () => {
  it('adds and removes items with accessible remove buttons', async () => {
    const user = userEvent.setup()
    renderOrderForm()

    const addButton = await screen.findByRole('button', { name: /Add item/i })
    await user.click(addButton)
    expect(await screen.findByText('Select product')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove item 1' })).not.toBeInTheDocument()

    await user.click(addButton)
    expect(screen.getByRole('button', { name: 'Remove item 2' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remove item 2' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Remove item 2' })).not.toBeInTheDocument())
  })

  it('disables adding items when no products are available', async () => {
    renderOrderForm({ productOptions: [] })

    expect(await screen.findByRole('button', { name: /Add item/i })).toBeDisabled()
  })

  it('shows a product loading error with a retry action', async () => {
    const onRetryProducts = vi.fn()
    const user = userEvent.setup()
    renderOrderForm({
      productOptions: [],
      productsError: new Error('Catalog down'),
      onRetryProducts,
    })

    expect(await screen.findByText('Failed to load products')).toBeInTheDocument()
    expect(screen.getByText('Catalog down')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetryProducts).toHaveBeenCalledTimes(1)
  })
})
