import { App } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { systemApi } from '@/shared/api/endpoints'

export function useHealthPage() {
  const { message } = App.useApp()

  const info = useQuery({ queryKey: ['system-info'], queryFn: systemApi.info })
  const health = useQuery({ queryKey: ['system-health'], queryFn: systemApi.health })
  const redis = useQuery({ queryKey: ['system-health-redis'], queryFn: systemApi.healthRedis, retry: false })

  const refreshAll = () => {
    void info.refetch()
    void health.refetch()
    void redis.refetch()
    message.success('Refetched')
  }

  return { info, health, redis, refreshAll }
}
