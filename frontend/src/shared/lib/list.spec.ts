import { describe, expect, it } from 'vitest'
import { normalizeList } from './list'

const meta = {
  page: 1,
  limit: 10,
  total: 42,
  totalPages: 5,
  hasNextPage: true,
  hasPreviousPage: false,
}

describe('normalizeList', () => {
  it('normalizes v1 { data, meta } responses', () => {
    const result = normalizeList<{ id: number }>('v1', { data: [{ id: 1 }], meta })
    expect(result).toEqual({ items: [{ id: 1 }], total: 42 })
  })

  it('normalizes v2 { items, pagination } responses', () => {
    const result = normalizeList<{ id: number }>('v2', { items: [{ id: 2 }], pagination: meta })
    expect(result).toEqual({ items: [{ id: 2 }], total: 42 })
  })

  it('normalizes raw { items, meta } responses and tolerates empty payloads', () => {
    expect(normalizeList<{ id: number }>('raw', { items: [{ id: 3 }], meta })).toEqual({
      items: [{ id: 3 }],
      total: 42,
    })
    expect(normalizeList('raw', undefined)).toEqual({ items: [], total: 0 })
  })
})
