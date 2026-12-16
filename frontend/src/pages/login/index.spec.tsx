import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { App as AntApp } from 'antd'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, useSessionStore } from '@/entities/session/model'
import { authApi } from '@/shared/api/endpoints'
import type { AuthResponse } from '@/shared/types'
import { LoginPage } from './index'

vi.mock('@/shared/api/endpoints', () => ({
  authApi: {
    login: vi.fn(),
    forgotPassword: vi.fn(),
    resetPassword: vi.fn(),
  },
}))

const mockedLogin = vi.mocked(authApi.login)

const authResponse: AuthResponse = {
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
  tokenType: 'bearer',
  expiresIn: 3600,
  refreshExpiresIn: 604800,
  user: {
    id: 1,
    name: 'Admin User',
    email: 'admin@example.com',
    role: 'admin',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
}

function renderLoginPage() {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AntApp>
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/dashboard" element={<div>Dashboard page</div>} />
          </Routes>
        </MemoryRouter>
      </AntApp>
    </QueryClientProvider>,
  )
}

describe('LoginPage', () => {
  beforeEach(() => {
    clearSession()
    localStorage.clear()
    mockedLogin.mockReset()
  })

  it('signs in with the seeded admin credentials and navigates to the dashboard', async () => {
    mockedLogin.mockResolvedValue(authResponse)
    const user = userEvent.setup()

    renderLoginPage()
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(mockedLogin).toHaveBeenCalled())
    expect(mockedLogin.mock.calls[0]?.[0]).toEqual({
      email: 'admin@example.com',
      password: 'Admin123!',
    })
    await waitFor(() =>
      expect(useSessionStore.getState()).toMatchObject({
        accessToken: 'access-1',
        refreshToken: 'refresh-1',
        user: authResponse.user,
      }),
    )
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument()
  })

  it('shows the backend error message when login fails', async () => {
    mockedLogin.mockRejectedValue({
      response: { data: { message: 'Invalid email or password' } },
    })
    const user = userEvent.setup()

    renderLoginPage()
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('Invalid email or password')).toBeInTheDocument()
    expect(screen.queryByText('Dashboard page')).not.toBeInTheDocument()
    expect(useSessionStore.getState().accessToken).toBeNull()
  })
})
