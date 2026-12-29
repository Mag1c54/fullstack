import { useQuery } from '@tanstack/react-query'
import { useSessionStore } from '@/entities/session/model'
import { departmentsApi, ordersApi, productsApi, systemApi, tasksApi, usersApi } from '@/shared/api/endpoints'

export function useDashboardPage() {
  const user = useSessionStore((s) => s.user)
  const isAdmin = user?.role === 'admin'

  const info = useQuery({ queryKey: ['system-info'], queryFn: systemApi.info })
  const health = useQuery({ queryKey: ['system-health'], queryFn: systemApi.health })
  const products = useQuery({
    queryKey: ['products', 'dashboard'],
    queryFn: () => productsApi.listV1({ page: 1, limit: 1 }),
  })
  const orders = useQuery({ queryKey: ['orders', 'dashboard'], queryFn: () => ordersApi.list({ page: 1, limit: 1 }) })
  const tasks = useQuery({ queryKey: ['tasks', 'dashboard'], queryFn: () => tasksApi.list({ page: 1, limit: 1 }) })
  const departments = useQuery({
    queryKey: ['departments', 'dashboard'],
    queryFn: () => departmentsApi.list({ page: 1, limit: 1 }),
  })
  const users = useQuery({
    queryKey: ['users', 'dashboard'],
    queryFn: () => usersApi.list({ page: 1, limit: 1 }),
    enabled: isAdmin,
  })

  return { user, isAdmin, info, health, products, orders, tasks, departments, users }
}
