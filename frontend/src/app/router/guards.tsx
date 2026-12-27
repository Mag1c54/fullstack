import { Navigate, Outlet } from 'react-router-dom'
import { useSessionStore } from '@/entities/session/model'
import type { UserRole } from '@/shared/types'

export function ProtectedRoute() {
  const token = useSessionStore((s) => s.accessToken)
  if (!token) return <Navigate to="/login" replace />
  return <Outlet />
}

export function PublicOnlyRoute() {
  const token = useSessionStore((s) => s.accessToken)
  if (token) return <Navigate to="/dashboard" replace />
  return <Outlet />
}

type RoleRouteProps = {
  roles: readonly UserRole[]
}

export function RoleRoute({ roles }: RoleRouteProps) {
  const token = useSessionStore((s) => s.accessToken)
  const role = useSessionStore((s) => s.user?.role)
  if (!token) return <Navigate to="/login" replace />
  if (!role || !roles.includes(role)) return <Navigate to="/dashboard" replace />
  return <Outlet />
}
