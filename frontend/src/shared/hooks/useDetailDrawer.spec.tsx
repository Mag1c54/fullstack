import { App as AntApp } from 'antd'
import { act, renderHook } from '@testing-library/react'
import type { PropsWithChildren } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useDetailDrawer } from './useDetailDrawer'

function wrapper({ children }: PropsWithChildren) {
  return <AntApp>{children}</AntApp>
}

describe('useDetailDrawer', () => {
  it('opens the drawer immediately while the detail is loading', async () => {
    let resolveDetail!: (value: { id: number }) => void
    const pending = new Promise<{ id: number }>((resolve) => {
      resolveDetail = resolve
    })
    const fetchDetail = vi.fn(() => pending)

    const { result } = renderHook(() => useDetailDrawer(fetchDetail), { wrapper })

    let call!: Promise<void>
    act(() => {
      call = result.current.openDetail(1)
    })

    expect(result.current.open).toBe(true)
    expect(result.current.loading).toBe(true)
    expect(result.current.detail).toBeNull()

    await act(async () => {
      resolveDetail({ id: 1 })
      await call
    })

    expect(result.current.open).toBe(true)
    expect(result.current.loading).toBe(false)
    expect(result.current.detail).toEqual({ id: 1 })
  })

  it('ignores stale detail responses when another record is opened', async () => {
    let resolveFirst!: (value: { id: number }) => void
    const first = new Promise<{ id: number }>((resolve) => {
      resolveFirst = resolve
    })
    const fetchDetail = vi
      .fn<(id: number) => Promise<{ id: number }>>()
      .mockImplementationOnce(() => first)
      .mockResolvedValueOnce({ id: 2 })

    const { result } = renderHook(() => useDetailDrawer(fetchDetail), { wrapper })

    let firstCall!: Promise<void>
    act(() => {
      firstCall = result.current.openDetail(1)
    })
    expect(result.current.loading).toBe(true)

    await act(async () => {
      await result.current.openDetail(2)
    })
    expect(result.current.detail).toEqual({ id: 2 })
    expect(result.current.open).toBe(true)
    expect(result.current.loading).toBe(false)

    await act(async () => {
      resolveFirst({ id: 1 })
      await firstCall
    })
    expect(result.current.detail).toEqual({ id: 2 })
    expect(result.current.loading).toBe(false)
  })

  it('ignores a detail response that arrives after the drawer was closed', async () => {
    let resolveDetail!: (value: { id: number }) => void
    const pending = new Promise<{ id: number }>((resolve) => {
      resolveDetail = resolve
    })
    const fetchDetail = vi.fn(() => pending)

    const { result } = renderHook(() => useDetailDrawer(fetchDetail), { wrapper })

    let call!: Promise<void>
    act(() => {
      call = result.current.openDetail(1)
    })
    act(() => {
      result.current.close()
    })

    await act(async () => {
      resolveDetail({ id: 1 })
      await call
    })

    expect(result.current.detail).toBeNull()
    expect(result.current.open).toBe(false)
    expect(result.current.loading).toBe(false)
  })

  it('exposes load errors and refreshes the currently open record', async () => {
    const fetchDetail = vi
      .fn<(id: number) => Promise<{ id: number }>>()
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce({ id: 7 })

    const { result } = renderHook(() => useDetailDrawer(fetchDetail), { wrapper })

    await act(async () => {
      await result.current.openDetail(7)
    })
    expect(result.current.open).toBe(true)
    expect(result.current.error).toBe('Network down')
    expect(result.current.detail).toBeNull()
    expect(result.current.loading).toBe(false)

    await act(async () => {
      await result.current.refresh()
    })
    expect(result.current.error).toBeNull()
    expect(result.current.detail).toEqual({ id: 7 })
  })

  it('shows a local record immediately via show', () => {
    const { result } = renderHook(() => useDetailDrawer<{ id: number }>(), { wrapper })

    act(() => result.current.show({ id: 42 }))

    expect(result.current.open).toBe(true)
    expect(result.current.detail).toEqual({ id: 42 })
    expect(result.current.loading).toBe(false)
    expect(result.current.error).toBeNull()
  })
})
