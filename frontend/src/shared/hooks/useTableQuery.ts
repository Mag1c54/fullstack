import { useQuery } from '@tanstack/react-query'
import type { QueryKey, UseQueryOptions } from '@tanstack/react-query'
import { normalizeList } from '@/shared/lib/list'
import type { ListVersion } from '@/shared/lib/list'
import type { QueryParams } from '@/shared/types/api'
import type { useTableState } from './useTableState'

export type TableState = ReturnType<typeof useTableState>

export type TableQueryOptions<TResponse> = {
  table: TableState
  queryKey: (params: QueryParams) => QueryKey
  queryFn: (params: QueryParams) => Promise<TResponse>
  filters?: Record<string, QueryParams[string]>
  version?: ListVersion
  enabled?: boolean
  includeSort?: boolean
  refetchInterval?: UseQueryOptions<TResponse, Error>['refetchInterval']
}

export function useTableQuery<TResponse, TRow>({
  table,
  queryKey,
  queryFn,
  filters,
  version = 'v1',
  enabled,
  includeSort = true,
  refetchInterval,
}: TableQueryOptions<TResponse>) {
  const params: QueryParams = {
    page: table.page,
    limit: table.limit,
    ...filters,
    ...(includeSort ? { sortBy: table.sortBy, order: table.order } : {}),
  }

  const query = useQuery<TResponse, Error>({
    queryKey: queryKey(params),
    queryFn: () => queryFn(params),
    enabled,
    refetchInterval,
  })

  const { items, total } = normalizeList<TRow>(version, query.data)

  return {
    query,
    params,
    items,
    total,
    pagination: { ...table.pagination, total },
  }
}
