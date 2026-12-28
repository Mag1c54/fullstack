import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { clearSession, setSession } from '@/entities/session/model'
import type { User } from '@/shared/types'
import { ProtectedRoute, PublicOnlyRoute, RoleRoute } from './guards'

const user: User = {
  id: 1,
  name: 'Test User',
  email: 'user@example.com',
  role: 'user',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

function login(role: User['role'] = 'user') {
  setSession({ user: { ...user, role }, accessToken: 'access', refreshToken: 'refresh' })
}

describe('route guards', () => {
  beforeEach(() => {
    clearSession()
  })

  it('redirects unauthenticated users from protected routes to /login', () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<div>Dashboard</div>} />
          </Route>
          <Route path="/login" element={<div>Login screen</div>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('Login screen')).toBeInTheDocument()
    expect(screen.queryByText('Dashboard')).not.toBeInTheDocument()
  })

  it('renders protected routes for authenticated users', () => {
    login()

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<div>Dashboard</div>} />
          </Route>
          <Route path="/login" element={<div>Login screen</div>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('Dashboard')).toBeInTheDocument()
  })

  it('redirects authenticated users away from public-only routes', () => {
    login()

    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route element={<PublicOnlyRoute />}>
            <Route path="/login" element={<div>Login screen</div>} />
          </Route>
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('Dashboard')).toBeInTheDocument()
    expect(screen.queryByText('Login screen')).not.toBeInTheDocument()
  })

  it('renders public-only routes for unauthenticated users', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route element={<PublicOnlyRoute />}>
            <Route path="/login" element={<div>Login screen</div>} />
          </Route>
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('Login screen')).toBeInTheDocument()
  })

  it('shows access denied instead of redirecting users without the required role', () => {
    login('manager')

    render(
      <MemoryRouter initialEntries={['/users']}>
        <Routes>
          <Route element={<RoleRoute roles={['admin']} />}>
            <Route path="/users" element={<div>Users admin page</div>} />
          </Route>
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('Access denied')).toBeInTheDocument()
    expect(screen.getByText('Admin role required')).toBeInTheDocument()
    expect(screen.getByText('Required roles: admin. Your role: manager.')).toBeInTheDocument()
    expect(screen.queryByText('Users admin page')).not.toBeInTheDocument()
    expect(screen.queryByText('Dashboard')).not.toBeInTheDocument()
  })

  it('renders role-guarded routes for allowed roles', () => {
    login('manager')

    render(
      <MemoryRouter initialEntries={['/reports']}>
        <Routes>
          <Route element={<RoleRoute roles={['admin', 'manager']} />}>
            <Route path="/reports" element={<div>Reports manager page</div>} />
          </Route>
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('Reports manager page')).toBeInTheDocument()
  })
})
