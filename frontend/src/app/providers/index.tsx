import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { App as AntApp, ConfigProvider, theme } from 'antd'
import type { PropsWithChildren } from 'react'
import { useState } from 'react'
import { registerQueryClient } from '@/shared/api/query-cache'
import { shouldRetryQuery } from '@/shared/lib/utils'
import { AppErrorBoundary } from '../error-boundary'

export function AppProviders({ children }: PropsWithChildren) {
  const [queryClient] = useState(() => {
    const client = new QueryClient({
      defaultOptions: {
        queries: {
          retry: shouldRetryQuery,
          refetchOnWindowFocus: false,
          staleTime: 15_000,
        },
      },
    })
    registerQueryClient(client)
    return client
  })

  return (
    <ConfigProvider
      theme={{
        algorithm: theme.defaultAlgorithm,
        token: {
          colorPrimary: '#1677ff',
          borderRadius: 8,
          fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        },
        components: {
          Layout: { siderBg: '#0f172a', headerBg: '#ffffff' },
          Menu: { darkItemBg: '#0f172a' },
        },
      }}
    >
      <AntApp>
        <QueryClientProvider client={queryClient}>
          <AppErrorBoundary>{children}</AppErrorBoundary>
          {import.meta.env.DEV ? <ReactQueryDevtools initialIsOpen={false} /> : null}
        </QueryClientProvider>
      </AntApp>
    </ConfigProvider>
  )
}
