import type { QueryClient } from '@tanstack/react-query'

let queryClient: QueryClient | null = null

export function registerQueryClient(client: QueryClient) {
  queryClient = client
}

export function clearQueryCache() {
  if (!queryClient) return
  void queryClient.cancelQueries().catch(() => undefined)
  queryClient.clear()
}
