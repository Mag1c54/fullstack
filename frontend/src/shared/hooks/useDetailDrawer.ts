import { App } from 'antd'
import { useRef, useState } from 'react'
import { getErrorMessage } from '@/shared/lib/utils'

export function useDetailDrawer<T>(fetchDetail?: (id: number) => Promise<T>) {
  const { message } = App.useApp()
  const [detail, setDetail] = useState<T | null>(null)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const requestIdRef = useRef(0)

  const show = (data: T) => {
    requestIdRef.current += 1
    setDetail(data)
    setOpen(true)
    setLoading(false)
  }

  const openDetail = async (id: number) => {
    if (!fetchDetail) return
    const requestId = ++requestIdRef.current
    setLoading(true)
    try {
      const data = await fetchDetail(id)
      if (requestId !== requestIdRef.current) return
      setDetail(data)
      setOpen(true)
    } catch (e) {
      if (requestId !== requestIdRef.current) return
      message.error(getErrorMessage(e))
    } finally {
      if (requestId === requestIdRef.current) setLoading(false)
    }
  }

  const close = () => {
    requestIdRef.current += 1
    setOpen(false)
    setLoading(false)
  }

  return { detail, open, openDetail, show, close, loading }
}
