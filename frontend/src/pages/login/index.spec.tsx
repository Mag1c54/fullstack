import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { App as AntApp } from 'antd'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, useSessionStore } from '@/entities/session/model'
import { authApi, mfaApi, otpApi } from '@/shared/api/endpoints'
import type { AuthResponse } from '@/shared/types'
import { LoginPage } from './index'

vi.mock('@/shared/api/endpoints', () => ({
  authApi: {
    login: vi.fn(),
    forgotPassword: vi.fn(),
    resetPassword: vi.fn(),
  },
  mfaApi: {
    verify: vi.fn(),
  },
  oauthApi: {
    providers: vi.fn().mockResolvedValue([]),
    startUrl: vi.fn((provider: string) => `/api/v1/auth/oauth/${provider}/start`),
  },
  otpApi: {
    request: vi.fn(),
    verify: vi.fn(),
  },
}))

const mockedLogin = vi.mocked(authApi.login)
const mockedForgotPassword = vi.mocked(authApi.forgotPassword)
const mockedMfaVerify = vi.mocked(mfaApi.verify)
const mockedOtpRequest = vi.mocked(otpApi.request)
const mockedOtpVerify = vi.mocked(otpApi.verify)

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
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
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

async function fillCredentials(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Email'), 'admin@example.com')
  await user.type(screen.getByLabelText('Password'), 'Admin123!')
}

function dialogByTitle(title: string): HTMLElement {
  const dialog = screen.getAllByRole('dialog').find((element) => element.textContent?.includes(title))
  if (!dialog) throw new Error(`Dialog "${title}" not found`)
  return dialog
}

describe('LoginPage', () => {
  beforeEach(() => {
    clearSession()
    localStorage.clear()
    mockedLogin.mockReset()
    mockedForgotPassword.mockReset()
    mockedMfaVerify.mockReset()
    mockedOtpRequest.mockReset()
    mockedOtpVerify.mockReset()
  })

  it('does not prefill credentials and signs in with the entered credentials', async () => {
    mockedLogin.mockResolvedValue(authResponse)
    const user = userEvent.setup()

    renderLoginPage()
    expect(screen.getByLabelText('Email')).toHaveValue('')
    expect(screen.getByLabelText('Password')).toHaveValue('')

    await fillCredentials(user)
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
    await fillCredentials(user)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('Invalid email or password')).toBeInTheDocument()
    expect(screen.queryByText('Dashboard page')).not.toBeInTheDocument()
    expect(useSessionStore.getState().accessToken).toBeNull()
  })

  it('completes login through the MFA challenge modal', async () => {
    mockedLogin.mockResolvedValue({ mfaRequired: true, challengeToken: 'challenge-1' })
    mockedMfaVerify.mockResolvedValue(authResponse)
    const user = userEvent.setup()

    renderLoginPage()
    await fillCredentials(user)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    const codeInput = await screen.findByLabelText('Authentication code')
    await user.type(codeInput, '123456')
    await user.click(screen.getByRole('button', { name: 'Verify' }))

    await waitFor(() =>
      expect(mockedMfaVerify.mock.calls[0]?.[0]).toEqual({ challengeToken: 'challenge-1', code: '123456' }),
    )
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument()
    expect(useSessionStore.getState().accessToken).toBe('access-1')
  })

  it('requests and verifies a one-time login code', async () => {
    mockedOtpRequest.mockResolvedValue({ message: 'Verification code sent.', devCode: '654321' })
    mockedOtpVerify.mockResolvedValue(authResponse)
    const user = userEvent.setup()

    renderLoginPage()
    await user.type(screen.getByLabelText('Email'), 'admin@example.com')
    await user.click(screen.getByRole('button', { name: 'Sign in with one-time code' }))
    await user.click(await screen.findByRole('button', { name: 'Send code' }))

    await waitFor(() =>
      expect(mockedOtpRequest.mock.calls[0]?.[0]).toEqual({
        channel: 'email',
        purpose: 'login',
        email: 'admin@example.com',
      }),
    )
    expect(await screen.findByText('654321')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Verification code'), '654321')
    await user.click(screen.getByRole('button', { name: 'Verify code' }))

    await waitFor(() =>
      expect(mockedOtpVerify.mock.calls[0]?.[0]).toEqual({
        channel: 'email',
        purpose: 'login',
        email: 'admin@example.com',
        code: '654321',
      }),
    )
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument()
  })

  it('asks for the MFA code when the OTP login returns an MFA challenge', async () => {
    mockedOtpRequest.mockResolvedValue({ message: 'Verification code sent.' })
    mockedOtpVerify.mockResolvedValue({ mfaRequired: true, challengeToken: 'otp-challenge' })
    mockedMfaVerify.mockResolvedValue(authResponse)
    const user = userEvent.setup()

    renderLoginPage()
    await user.type(screen.getByLabelText('Email'), 'admin@example.com')
    await user.click(screen.getByRole('button', { name: 'Sign in with one-time code' }))
    await user.click(await screen.findByRole('button', { name: 'Send code' }))
    await user.type(await screen.findByLabelText('Verification code'), '654321')
    await user.click(screen.getByRole('button', { name: 'Verify code' }))

    const codeInput = await screen.findByLabelText('Authentication code')
    await user.type(codeInput, '123456')
    await user.click(screen.getByRole('button', { name: 'Verify' }))

    await waitFor(() =>
      expect(mockedMfaVerify.mock.calls[0]?.[0]).toEqual({ challengeToken: 'otp-challenge', code: '123456' }),
    )
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument()
    expect(useSessionStore.getState().accessToken).toBe('access-1')
  })

  it('requests and resets a password using the dev code without the removed code field', async () => {
    mockedForgotPassword.mockResolvedValue({
      message: 'If the account exists, a reset code has been generated.',
      devCode: '111222',
    })
    const user = userEvent.setup()

    renderLoginPage()
    await user.click(screen.getByRole('button', { name: 'Forgot password?' }))
    await user.type(await screen.findByPlaceholderText('user@example.com'), 'user@example.com')
    await user.click(screen.getByRole('button', { name: 'Send reset code' }))

    await waitFor(() => expect(mockedForgotPassword.mock.calls[0]?.[0]).toEqual({ email: 'user@example.com' }))
    expect(await screen.findByText('111222')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'I already have a code' }))
    expect(await screen.findByLabelText('Reset code')).toHaveValue('111222')
  })

  it('resends the login OTP without requiring the verification code', async () => {
    mockedOtpRequest.mockResolvedValue({ message: 'Verification code sent.', devCode: '654321' })
    const user = userEvent.setup()

    renderLoginPage()
    await user.type(screen.getByLabelText('Email'), 'admin@example.com')
    await user.click(screen.getByRole('button', { name: 'Sign in with one-time code' }))
    await user.click(await screen.findByRole('button', { name: 'Send code' }))
    await waitFor(() => expect(mockedOtpRequest).toHaveBeenCalledTimes(1))

    await user.click(await screen.findByRole('button', { name: 'Resend code' }))
    await waitFor(() => expect(mockedOtpRequest).toHaveBeenCalledTimes(2))
    expect(mockedOtpRequest.mock.calls[1]?.[0]).toEqual({
      channel: 'email',
      purpose: 'login',
      email: 'admin@example.com',
    })
  })

  it('prefills the forgot-password email from the login form and clears state when closed', async () => {
    mockedForgotPassword.mockResolvedValue({
      message: 'If the account exists, a reset code has been generated.',
      devCode: '111222',
    })
    const user = userEvent.setup()

    renderLoginPage()
    await user.type(screen.getByLabelText('Email'), 'admin@example.com')
    await user.click(screen.getByRole('button', { name: 'Forgot password?' }))

    const forgotDialog = dialogByTitle('Forgot password')
    expect(within(forgotDialog).getByPlaceholderText('user@example.com')).toHaveValue('admin@example.com')
    await user.click(within(forgotDialog).getByRole('button', { name: 'Send reset code' }))
    expect(await within(forgotDialog).findByText('111222')).toBeInTheDocument()

    await user.click(within(forgotDialog).getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Forgot password?' }))

    const reopenedDialog = dialogByTitle('Forgot password')
    expect(within(reopenedDialog).getByPlaceholderText('user@example.com')).toHaveValue('admin@example.com')
    expect(within(reopenedDialog).queryByText('111222')).not.toBeInTheDocument()
  })

  it('resets the reset-password form after closing the modal', async () => {
    const user = userEvent.setup()

    renderLoginPage()
    await user.click(screen.getByRole('button', { name: 'Forgot password?' }))
    const forgotDialog = dialogByTitle('Forgot password')
    await user.click(within(forgotDialog).getByRole('button', { name: 'I already have a code' }))

    const resetDialog = dialogByTitle('Reset password')
    await user.type(within(resetDialog).getByLabelText('Reset code'), '999999')
    await user.click(within(resetDialog).getByRole('button', { name: 'Close' }))

    await user.click(screen.getByRole('button', { name: 'Forgot password?' }))
    await user.click(within(dialogByTitle('Forgot password')).getByRole('button', { name: 'I already have a code' }))
    expect(within(dialogByTitle('Reset password')).getByLabelText('Reset code')).toHaveValue('')
  })
})
