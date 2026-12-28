import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DataTable } from './DataTable'

const columns = [{ title: 'Name', dataIndex: 'name' }]

describe('DataTable', () => {
  it('shows the load error with a retry action', async () => {
    const onRetry = vi.fn()
    const user = userEvent.setup()

    render(<DataTable columns={columns} dataSource={[]} error={new Error('Server unavailable')} onRetry={onRetry} />)

    expect(screen.getByText('Failed to load data')).toBeInTheDocument()
    expect(screen.getByText('Server unavailable')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('omits the error banner when there is no error', () => {
    render(<DataTable columns={columns} dataSource={[{ id: 1, name: 'Widget' }]} />)

    expect(screen.getByText('Widget')).toBeInTheDocument()
    expect(screen.queryByText('Failed to load data')).not.toBeInTheDocument()
  })
})
