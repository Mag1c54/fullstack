import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { App as AntApp } from 'antd'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession } from '@/entities/session/model'
import { authApi } from '@/shared/api/endpoints'
import type { AuthResponse } from '@/shared/types'
import { RegisterPage } from './index'

vi.mock('@/shared/api/endpoints', () => ({
  authApi: {
    register: vi.fn(),
  },
}))

const mockedRegister = vi.mocked(authApi.register)

const authResponse: AuthResponse = {
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
  tokenType: 'bearer',
  expiresIn: 3600,
  refreshExpiresIn: 604800,
  user: {
    id: 2,
    name: 'Jane Doe',
    email: 'jane@example.com',
    role: 'user',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
}

function renderRegisterPage() {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AntApp>
        <MemoryRouter initialEntries={['/register']}>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/dashboard" element={<div>Dashboard page</div>} />
          </Routes>
        </MemoryRouter>
      </AntApp>
    </QueryClientProvider>,
  )
}

describe('RegisterPage', () => {
  beforeEach(() => {
    clearSession()
    localStorage.clear()
    mockedRegister.mockReset()
  })

  it('rejects a password without uppercase, lowercase and digit requirements', async () => {
    const user = userEvent.setup()
    renderRegisterPage()

    await user.type(screen.getByLabelText('Name'), 'Jane Doe')
    await user.type(screen.getByLabelText('Email'), 'jane@example.com')
    await user.type(screen.getByLabelText('Password'), 'weakpassword')
    await user.click(screen.getByRole('button', { name: 'Register' }))

    expect(await screen.findByText('Min 8 chars with uppercase, lowercase and a digit')).toBeInTheDocument()
    expect(mockedRegister).not.toHaveBeenCalled()
  })

  it('submits registration with a strong password', async () => {
    mockedRegister.mockResolvedValue(authResponse)
    const user = userEvent.setup()
    renderRegisterPage()

    await user.type(screen.getByLabelText('Name'), 'Jane Doe')
    await user.type(screen.getByLabelText('Email'), 'jane@example.com')
    await user.type(screen.getByLabelText('Password'), 'StrongPass1')
    await user.click(screen.getByRole('button', { name: 'Register' }))

    await waitFor(() =>
      expect(mockedRegister.mock.calls[0]?.[0]).toEqual({
        name: 'Jane Doe',
        email: 'jane@example.com',
        password: 'StrongPass1',
      }),
    )
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument()
  })
})
