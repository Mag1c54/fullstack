import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { VersionedDataTable } from './VersionedDataTable'

const columns = [{ title: 'Name', dataIndex: 'name' }]

describe('VersionedDataTable', () => {
  it('renders rows from a v2 response and forwards pagination changes', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    const query = {
      data: {
        items: [{ id: 1, name: 'Widget' }],
        pagination: {
          page: 1,
          limit: 10,
          total: 25,
          totalPages: 3,
          hasNextPage: true,
          hasPreviousPage: false,
        },
      },
      error: null,
      isLoading: false,
      isFetching: false,
      refetch: vi.fn(),
    }

    render(
      <VersionedDataTable
        version="v2"
        query={query}
        columns={columns}
        table={{ pagination: { page: 1, pageSize: 10, onChange } }}
      />,
    )

    expect(screen.getByText('Widget')).toBeInTheDocument()
    await user.click(screen.getByText('2', { selector: 'a' }))
    expect(onChange).toHaveBeenCalledWith(2, 10)
  })

  it('retries the query from the error banner', async () => {
    const refetch = vi.fn()
    const user = userEvent.setup()

    render(
      <VersionedDataTable
        query={{
          data: undefined,
          error: new Error('Server unavailable'),
          isLoading: false,
          isFetching: false,
          refetch,
        }}
        columns={columns}
        table={{ pagination: { page: 1, pageSize: 10, onChange: vi.fn() } }}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })
})
