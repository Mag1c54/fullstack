import { useRef, useState } from 'react'
import { getErrorMessage } from '@/shared/lib/utils'

export function useDetailDrawer<T>(fetchDetail?: (id: number) => Promise<T>) {
  const [detail, setDetail] = useState<T | null>(null)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requestIdRef = useRef(0)
  const detailIdRef = useRef<number | null>(null)

  const show = (data: T) => {
    requestIdRef.current += 1
    detailIdRef.current = null
    setDetail(data)
    setError(null)
    setOpen(true)
    setLoading(false)
  }

  const load = async (id: number) => {
    if (!fetchDetail) return
    const requestId = ++requestIdRef.current
    detailIdRef.current = id
    setLoading(true)
    setError(null)
    try {
      const data = await fetchDetail(id)
      if (requestId !== requestIdRef.current) return
      setDetail(data)
    } catch (e) {
      if (requestId !== requestIdRef.current) return
      setDetail(null)
      setError(getErrorMessage(e))
    } finally {
      if (requestId === requestIdRef.current) setLoading(false)
    }
  }

  const openDetail = async (id: number) => {
    if (!fetchDetail) return
    detailIdRef.current = id
    setDetail(null)
    setError(null)
    setOpen(true)
    await load(id)
  }

  const refresh = async () => {
    if (detailIdRef.current === null) return
    await load(detailIdRef.current)
  }

  const close = () => {
    requestIdRef.current += 1
    detailIdRef.current = null
    setOpen(false)
    setLoading(false)
    setError(null)
  }

  return { detail, open, openDetail, show, close, loading, error, refresh }
}
