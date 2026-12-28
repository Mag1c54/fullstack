import { useState } from 'react'

export function useTableState(initialSortBy = 'createdAt', initialLimit = 10) {
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(initialLimit)
  const [sortBy, setSortByState] = useState(initialSortBy)
  const [order, setOrderState] = useState<'asc' | 'desc'>('desc')

  const setSortBy = (value: string) => {
    setSortByState(value)
    setPage(1)
  }

  const setOrder = (value: 'asc' | 'desc') => {
    setOrderState(value)
    setPage(1)
  }

  const resetPage = () => setPage(1)

  return {
    page,
    limit,
    sortBy,
    order,
    setPage,
    setSortBy,
    setOrder,
    resetPage,
    pagination: {
      page,
      pageSize: limit,
      onChange: (nextPage: number, nextLimit: number) => {
        if (nextLimit !== limit) {
          setLimit(nextLimit)
          setPage(1)
          return
        }
        setPage(nextPage)
      },
    },
  }
}
