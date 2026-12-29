import type { PaginatedResponse, PaginationMeta } from '@/shared/types'

export type ListVersion = 'v1' | 'v2' | 'raw'

export type NormalizedList<T> = {
  items: T[]
  total: number
}

type V2ListResponse<T> = {
  items: T[]
  pagination: PaginationMeta
}

type RawListResponse<T> = {
  items: T[]
  meta: PaginationMeta
}

export const listAdapters = {
  v1: <T>(response?: Partial<PaginatedResponse<T>>): NormalizedList<T> => ({
    items: response?.data ?? [],
    total: response?.meta?.total ?? 0,
  }),
  v2: <T>(response?: Partial<V2ListResponse<T>>): NormalizedList<T> => ({
    items: response?.items ?? [],
    total: response?.pagination?.total ?? 0,
  }),
  raw: <T>(response?: Partial<RawListResponse<T>>): NormalizedList<T> => ({
    items: response?.items ?? [],
    total: response?.meta?.total ?? 0,
  }),
}

export function normalizeList<T>(version: ListVersion, response: unknown): NormalizedList<T> {
  switch (version) {
    case 'v2':
      return listAdapters.v2<T>(response as Partial<V2ListResponse<T>> | undefined)
    case 'raw':
      return listAdapters.raw<T>(response as Partial<RawListResponse<T>> | undefined)
    case 'v1':
    default:
      return listAdapters.v1<T>(response as Partial<PaginatedResponse<T>> | undefined)
  }
}
