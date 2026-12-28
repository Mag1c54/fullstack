import { Button, Card } from 'antd'
import { Navigate, Outlet, useNavigate } from 'react-router-dom'
import { useSessionStore } from '@/entities/session/model'
import { AccessDenied, PageHeader } from '@/shared/ui'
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

function describeRoles(roles: readonly UserRole[]): string {
  const labels = roles.map((role) => `${role.charAt(0).toUpperCase()}${role.slice(1)}`)
  if (labels.length === 0) return 'Required role'
  if (labels.length === 1) return `${labels[0]} role required`
  return `${labels.slice(0, -1).join(', ')} or ${labels[labels.length - 1]} role required`
}

export function RoleRoute({ roles }: RoleRouteProps) {
  const token = useSessionStore((s) => s.accessToken)
  const role = useSessionStore((s) => s.user?.role)
  const navigate = useNavigate()
  if (!token) return <Navigate to="/login" replace />
  if (!role || !roles.includes(role)) {
    return (
      <>
        <PageHeader title="Access denied" subtitle="This section is not available for your role." />
        <Card className="page-card">
          <AccessDenied
            message={describeRoles(roles)}
            description={`Required roles: ${roles.join(', ')}. Your role: ${role ?? 'unknown'}.`}
          />
          <Button style={{ marginTop: 16 }} onClick={() => navigate('/dashboard')}>
            Back to dashboard
          </Button>
        </Card>
      </>
    )
  }
  return <Outlet />
}
