import { App } from 'antd'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { QueryKey } from '@tanstack/react-query'
import { getErrorMessage } from '@/shared/lib/utils'

export type ApiMutationOptions<TData, TVariables> = {
  mutationFn: (variables: TVariables) => Promise<TData>
  successMessage: string | ((data: TData, variables: TVariables) => string)
  invalidateKeys?: readonly QueryKey[]
  onSuccess?: (data: TData, variables: TVariables) => void
  onError?: (error: Error) => void
}

export function useApiMutation<TData = unknown, TVariables = void>({
  mutationFn,
  successMessage,
  invalidateKeys = [],
  onSuccess,
  onError,
}: ApiMutationOptions<TData, TVariables>) {
  const { message } = App.useApp()
  const queryClient = useQueryClient()

  return useMutation<TData, Error, TVariables>({
    mutationFn,
    onSuccess: (data, variables) => {
      message.success(typeof successMessage === 'function' ? successMessage(data, variables) : successMessage)
      onSuccess?.(data, variables)
      for (const queryKey of invalidateKeys) {
        void queryClient.invalidateQueries({ queryKey })
      }
    },
    onError: (error) => {
      message.error(getErrorMessage(error))
      onError?.(error)
    },
  })
}
