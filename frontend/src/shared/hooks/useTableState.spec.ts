import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useTableState } from './useTableState'

describe('useTableState', () => {
  it('updates page and limit from table pagination', () => {
    const { result } = renderHook(() => useTableState())

    act(() => result.current.pagination.onChange(3, 25))

    expect(result.current.page).toBe(3)
    expect(result.current.limit).toBe(25)
    expect(result.current.pagination).toMatchObject({ page: 3, pageSize: 25 })
  })

  it('resets the current page when sort controls change', () => {
    const { result } = renderHook(() => useTableState('createdAt', 20))

    act(() => result.current.pagination.onChange(2, 20))
    act(() => result.current.setSortBy('name'))

    expect(result.current.sortBy).toBe('name')
    expect(result.current.page).toBe(1)

    act(() => result.current.pagination.onChange(4, 20))
    act(() => result.current.setOrder('asc'))

    expect(result.current.order).toBe('asc')
    expect(result.current.page).toBe(1)
  })
})
