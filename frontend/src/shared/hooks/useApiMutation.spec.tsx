import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { App as AntApp } from 'antd'
import { act, renderHook, screen, waitFor } from '@testing-library/react'
import type { PropsWithChildren } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useApiMutation } from './useApiMutation'

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })
  const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')

  function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={queryClient}>
        <AntApp>{children}</AntApp>
      </QueryClientProvider>
    )
  }

  return { Wrapper, invalidateSpy }
}

describe('useApiMutation', () => {
  it('calls onSuccess and invalidates the configured query keys', async () => {
    const { Wrapper, invalidateSpy } = createWrapper()
    const onSuccess = vi.fn()
    const { result } = renderHook(
      () =>
        useApiMutation({
          mutationFn: async (id: number) => ({ id }),
          successMessage: 'Saved',
          invalidateKeys: [['items']],
          onSuccess,
        }),
      { wrapper: Wrapper },
    )

    act(() => result.current.mutate(7))

    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith({ id: 7 }, 7))
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['items'] })
    expect(await screen.findByText('Saved')).toBeInTheDocument()
  })

  it('shows a readable error message when the mutation fails', async () => {
    const { Wrapper } = createWrapper()
    const onError = vi.fn()
    const { result } = renderHook(
      () =>
        useApiMutation({
          mutationFn: async () => {
            throw { response: { data: { message: 'Validation failed' } } }
          },
          successMessage: 'Saved',
          onError,
        }),
      { wrapper: Wrapper },
    )

    act(() => result.current.mutate())

    await waitFor(() => expect(onError).toHaveBeenCalled())
    expect(await screen.findByText('Validation failed')).toBeInTheDocument()
  })
})
