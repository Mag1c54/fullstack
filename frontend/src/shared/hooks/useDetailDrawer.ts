import { App } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/shared/lib/utils'

export function useDetailDrawer<T>(fetchDetail?: (id: number) => Promise<T>) {
  const { message } = App.useApp()
  const [detail, setDetail] = useState<T | null>(null)
  const [open, setOpen] = useState(false)

  const show = (data: T) => {
    setDetail(data)
    setOpen(true)
  }

  const openDetail = async (id: number) => {
    if (!fetchDetail) return
    try {
      const data = await fetchDetail(id)
      show(data)
    } catch (e) {
      message.error(getErrorMessage(e))
    }
  }

  const close = () => setOpen(false)

  return { detail, open, openDetail, show, close }
}
