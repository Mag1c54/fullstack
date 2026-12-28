import { useState } from 'react'
import { Alert, Button, Divider, Form, Input, Modal, Select, Space, Typography } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { authApi, mfaApi, oauthApi, otpApi } from '@/shared/api/endpoints'
import { setSession } from '@/entities/session/model'
import { useApiMutation } from '@/shared/hooks'
import { AuthShell } from '@/shared/ui'
import { describeOAuthError } from '@/shared/lib/oauth'
import type { AuthResponse } from '@/shared/types'
import type {
  ForgotPasswordPayload,
  ForgotPasswordResponse,
  LoginPayload,
  LoginResult,
  OtpChannel,
  OtpRequestResponse,
  RequestOtpPayload,
  VerifyMfaPayload,
  VerifyOtpPayload,
  VerifyOtpResult,
} from '@/shared/types/api'

type ForgotForm = { email: string }
type ResetForm = { email: string; code: string; newPassword: string }
type MfaForm = { code: string }
type OtpForm = { channel: OtpChannel; email: string; code?: string }

export function LoginPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const oauthError = searchParams.get('oauthError')
  const [form] = Form.useForm<LoginPayload>()
  const [forgotOpen, setForgotOpen] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [devCode, setDevCode] = useState<string | null>(null)
  const [forgotForm] = Form.useForm<ForgotForm>()
  const [resetForm] = Form.useForm<ResetForm>()

  const [mfaChallenge, setMfaChallenge] = useState<string | null>(null)
  const [mfaForm] = Form.useForm<MfaForm>()

  const [otpOpen, setOtpOpen] = useState(false)
  const [otpRequested, setOtpRequested] = useState(false)
  const [otpMessage, setOtpMessage] = useState<string | null>(null)
  const [otpDevCode, setOtpDevCode] = useState<string | null>(null)
  const [otpForm] = Form.useForm<OtpForm>()

  const completeAuth = (data: AuthResponse) => {
    setSession({ user: data.user, accessToken: data.accessToken, refreshToken: data.refreshToken })
    navigate('/dashboard', { replace: true })
  }

  const loginMutation = useApiMutation<LoginResult, LoginPayload>({
    mutationFn: authApi.login,
    successMessage: (data) => ('mfaRequired' in data ? 'Enter your authentication code' : 'Logged in'),
    onSuccess: (data) => {
      if ('mfaRequired' in data) {
        mfaForm.resetFields()
        setMfaChallenge(data.challengeToken)
        return
      }
      completeAuth(data)
    },
  })

  const mfaMutation = useApiMutation<AuthResponse, VerifyMfaPayload>({
    mutationFn: mfaApi.verify,
    successMessage: 'Logged in',
    onSuccess: (data) => {
      setMfaChallenge(null)
      mfaForm.resetFields()
      completeAuth(data)
    },
  })

  const providersQuery = useQuery({
    queryKey: ['oauth', 'providers'],
    queryFn: oauthApi.providers,
    retry: false,
  })

  const otpRequestMutation = useApiMutation<OtpRequestResponse, RequestOtpPayload>({
    mutationFn: otpApi.request,
    successMessage: (data) => data.message || 'Verification code sent',
    onSuccess: (data) => {
      setOtpRequested(true)
      setOtpMessage(data.message)
      setOtpDevCode(data.devCode ?? null)
    },
  })

  const resetOtpState = () => {
    setOtpOpen(false)
    setOtpRequested(false)
    setOtpMessage(null)
    setOtpDevCode(null)
    otpForm.resetFields()
  }

  const otpVerifyMutation = useApiMutation<VerifyOtpResult, VerifyOtpPayload>({
    mutationFn: otpApi.verify,
    successMessage: (data) => ('mfaRequired' in data ? 'Enter your authentication code' : 'Signed in'),
    onSuccess: (data) => {
      if ('mfaRequired' in data) {
        resetOtpState()
        mfaForm.resetFields()
        setMfaChallenge(data.challengeToken)
        return
      }
      if ('accessToken' in data) {
        resetOtpState()
        completeAuth(data)
      }
    },
  })

  const forgotMutation = useApiMutation<ForgotPasswordResponse, ForgotPasswordPayload>({
    mutationFn: authApi.forgotPassword,
    successMessage: (data) => data.message || 'If the account exists, a reset code has been sent.',
    onSuccess: (data, variables) => {
      const code = data.devCode ?? null
      setDevCode(code)
      resetForm.setFieldsValue({ email: variables.email, code: code ?? '' })
    },
  })

  const resetMutation = useApiMutation({
    mutationFn: authApi.resetPassword,
    successMessage: 'Password reset. You can sign in now.',
    onSuccess: () => {
      setResetOpen(false)
      setDevCode(null)
      forgotForm.resetFields()
      resetForm.resetFields()
    },
  })

  const openForgotModal = () => {
    setDevCode(null)
    forgotForm.resetFields()
    const email = form.getFieldValue('email')
    if (email) forgotForm.setFieldsValue({ email })
    setForgotOpen(true)
  }

  const closeForgotModal = () => {
    if (forgotMutation.isPending) return
    setForgotOpen(false)
    setDevCode(null)
    forgotForm.resetFields()
    resetForm.resetFields()
  }

  const openResetFromForgot = () => {
    const email = forgotForm.getFieldValue('email') || form.getFieldValue('email')
    setForgotOpen(false)
    setDevCode(null)
    forgotForm.resetFields()
    if (email) resetForm.setFieldsValue({ email })
    setResetOpen(true)
  }

  const closeResetModal = () => {
    if (resetMutation.isPending) return
    setResetOpen(false)
    resetForm.resetFields()
  }

  const openOtpModal = () => {
    otpForm.resetFields()
    otpForm.setFieldsValue({ channel: 'email', email: form.getFieldValue('email') ?? '' })
    setOtpRequested(false)
    setOtpMessage(null)
    setOtpDevCode(null)
    setOtpOpen(true)
  }

  const otpPending = otpRequestMutation.isPending || otpVerifyMutation.isPending

  const closeOtpModal = () => {
    if (otpPending) return
    setOtpOpen(false)
    otpForm.resetFields()
  }

  const buildOtpPayload = (values: OtpForm): RequestOtpPayload => ({
    channel: values.channel,
    purpose: 'login',
    email: values.email.trim().toLowerCase(),
  })

  const requestOtp = (values: OtpForm) => {
    otpRequestMutation.mutate(buildOtpPayload(values))
  }

  const resendOtp = () => {
    void otpForm
      .validateFields(['channel', 'email'])
      .then(() => {
        requestOtp(otpForm.getFieldsValue(true) as OtpForm)
      })
      .catch(() => undefined)
  }

  const verifyOtp = (values: OtpForm) => {
    if (!values.code?.trim()) return
    otpVerifyMutation.mutate({
      ...buildOtpPayload(values),
      code: values.code.trim(),
    })
  }

  return (
    <>
      <AuthShell title="Sign in" subtitle="Access the API test console">
        {oauthError && (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 16 }}
            message="OAuth sign-in failed"
            description={describeOAuthError(oauthError)}
          />
        )}
        <Form<LoginPayload> form={form} name="loginForm" layout="vertical" onFinish={(v) => loginMutation.mutate(v)}>
          <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]}>
            <Input placeholder="you@example.com" autoComplete="email" />
          </Form.Item>
          <Form.Item name="password" label="Password" rules={[{ required: true }]}>
            <Input.Password placeholder="Password" autoComplete="current-password" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={loginMutation.isPending}>
            Sign in
          </Button>
        </Form>
        <div style={{ marginTop: 12, display: 'flex', justifyContent: 'space-between' }}>
          <Button type="link" size="small" onClick={openOtpModal} style={{ padding: 0 }}>
            Sign in with one-time code
          </Button>
          <Button type="link" size="small" onClick={openForgotModal} style={{ padding: 0 }}>
            Forgot password?
          </Button>
        </div>

        {providersQuery.data && providersQuery.data.length > 0 && (
          <>
            <Divider plain>or continue with</Divider>
            <Space direction="vertical" style={{ width: '100%' }}>
              {providersQuery.data.map((item) => (
                <Button
                  key={item.provider}
                  block
                  disabled={!item.enabled}
                  onClick={() => {
                    window.location.assign(oauthApi.startUrl(item.provider))
                  }}
                >
                  Continue with {item.provider === 'google' ? 'Google' : 'Yandex'}
                  {!item.enabled ? ' (not configured)' : ''}
                </Button>
              ))}
            </Space>
          </>
        )}

        <Typography.Paragraph style={{ marginTop: 8, marginBottom: 0, textAlign: 'center' }}>
          No account? <Link to="/register">Register</Link>
        </Typography.Paragraph>
      </AuthShell>

      <Modal
        title="Two-factor authentication"
        open={mfaChallenge !== null}
        onCancel={() => {
          if (mfaMutation.isPending) return
          setMfaChallenge(null)
          mfaForm.resetFields()
        }}
        closable={!mfaMutation.isPending}
        mask={{ closable: !mfaMutation.isPending }}
        keyboard={!mfaMutation.isPending}
        footer={null}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          Enter the 6-digit code from your authenticator app or one of your backup codes.
        </Typography.Paragraph>
        <Form<MfaForm>
          form={mfaForm}
          name="loginMfaForm"
          layout="vertical"
          onFinish={(v) => {
            if (!mfaChallenge) return
            mfaMutation.mutate({ challengeToken: mfaChallenge, code: v.code.trim() })
          }}
        >
          <Form.Item name="code" label="Authentication code" rules={[{ required: true }]}>
            <Input autoComplete="one-time-code" placeholder="123456" maxLength={16} />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={mfaMutation.isPending}>
            Verify
          </Button>
        </Form>
      </Modal>

      <Modal
        title="Sign in with one-time code"
        open={otpOpen}
        onCancel={closeOtpModal}
        closable={!otpPending}
        mask={{ closable: !otpPending }}
        keyboard={!otpPending}
        footer={null}
        destroyOnHidden
      >
        <Form<OtpForm>
          form={otpForm}
          name="loginOtpForm"
          layout="vertical"
          onFinish={otpRequested ? verifyOtp : requestOtp}
          initialValues={{ channel: 'email' }}
        >
          <Form.Item name="channel" label="Delivery channel" rules={[{ required: true }]}>
            <Select
              disabled={otpRequested}
              options={[
                { value: 'email', label: 'Email' },
                { value: 'sms', label: 'SMS (phone on file)' },
              ]}
            />
          </Form.Item>
          <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]}>
            <Input placeholder="user@example.com" autoComplete="email" disabled={otpRequested} />
          </Form.Item>
          {otpRequested && (
            <Form.Item name="code" label="Verification code" rules={[{ required: true, min: 6 }]}>
              <Input placeholder="123456" autoComplete="one-time-code" maxLength={6} />
            </Form.Item>
          )}
          {otpMessage && (
            <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
              {otpMessage}
            </Typography.Paragraph>
          )}
          {otpDevCode && (
            <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
              Dev code: <Typography.Text code>{otpDevCode}</Typography.Text>
            </Typography.Paragraph>
          )}
          <Space direction="vertical" style={{ width: '100%' }}>
            {!otpRequested ? (
              <Button type="primary" htmlType="submit" block loading={otpRequestMutation.isPending}>
                Send code
              </Button>
            ) : (
              <>
                <Button type="primary" htmlType="submit" block loading={otpVerifyMutation.isPending}>
                  Verify code
                </Button>
                <Button type="link" block loading={otpRequestMutation.isPending} onClick={resendOtp}>
                  Resend code
                </Button>
              </>
            )}
          </Space>
        </Form>
      </Modal>

      <Modal
        title="Forgot password"
        open={forgotOpen}
        onCancel={closeForgotModal}
        closable={!forgotMutation.isPending}
        mask={{ closable: !forgotMutation.isPending }}
        keyboard={!forgotMutation.isPending}
        footer={null}
        destroyOnHidden
      >
        <Form form={forgotForm} name="forgotPasswordForm" layout="vertical" onFinish={(v) => forgotMutation.mutate(v)}>
          <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]}>
            <Input placeholder="user@example.com" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={forgotMutation.isPending}>
            Send reset code
          </Button>
        </Form>
        {devCode && (
          <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
            Dev code: <Typography.Text code>{devCode}</Typography.Text>
          </Typography.Paragraph>
        )}
        <Button type="link" onClick={openResetFromForgot} style={{ paddingLeft: 0, marginTop: 8 }}>
          I already have a code
        </Button>
      </Modal>

      <Modal
        title="Reset password"
        open={resetOpen}
        onCancel={closeResetModal}
        closable={!resetMutation.isPending}
        mask={{ closable: !resetMutation.isPending }}
        keyboard={!resetMutation.isPending}
        footer={null}
        destroyOnHidden
      >
        <Form form={resetForm} name="resetPasswordForm" layout="vertical" onFinish={(v) => resetMutation.mutate(v)}>
          <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="code" label="Reset code" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item
            name="newPassword"
            label="New password"
            rules={[
              { required: true, message: 'Enter a new password' },
              {
                pattern: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/,
                message: 'Min 8 chars with uppercase, lowercase and a digit',
              },
            ]}
            extra="Min 8 chars with uppercase, lowercase and a digit."
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={resetMutation.isPending}>
            Reset password
          </Button>
        </Form>
      </Modal>
    </>
  )
}
