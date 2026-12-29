import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { PropsWithChildren } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useTableQuery } from './useTableQuery'
import { useTableState } from './useTableState'

type TestRow = { id: number; name: string }
type TestResponse = {
  items: TestRow[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
    hasNextPage: boolean
    hasPreviousPage: boolean
  }
}

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return function wrapper({ children }: PropsWithChildren) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

describe('useTableQuery', () => {
  it('builds sorted params with filters and normalizes the response', async () => {
    const queryFn = vi.fn().mockResolvedValue({
      items: [{ id: 1, name: 'One' }],
      pagination: {
        page: 1,
        limit: 10,
        total: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    })

    const { result } = renderHook(
      () => {
        const table = useTableState()
        const list = useTableQuery<TestResponse, TestRow>({
          table,
          version: 'v2',
          filters: { search: 'one' },
          queryKey: (params) => ['test', params],
          queryFn,
        })
        return { table, list }
      },
      { wrapper: createWrapper() },
    )

    await waitFor(() => expect(result.current.list.items).toHaveLength(1))
    expect(queryFn).toHaveBeenCalledWith({
      page: 1,
      limit: 10,
      search: 'one',
      sortBy: 'createdAt',
      order: 'desc',
    })
    expect(result.current.list.items).toEqual([{ id: 1, name: 'One' }])
    expect(result.current.list.total).toBe(1)
    expect(result.current.list.pagination).toMatchObject({ page: 1, pageSize: 10, total: 1 })
  })

  it('omits sorting params when includeSort is disabled', async () => {
    const queryFn = vi.fn().mockResolvedValue({ data: [], meta: { total: 0 } })

    renderHook(
      () => {
        const table = useTableState()
        return useTableQuery({
          table,
          includeSort: false,
          queryKey: (params) => ['test', params],
          queryFn,
        })
      },
      { wrapper: createWrapper() },
    )

    await waitFor(() => expect(queryFn).toHaveBeenCalled())
    expect(queryFn).toHaveBeenCalledWith({ page: 1, limit: 10 })
  })
})
