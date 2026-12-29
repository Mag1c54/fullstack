import { Alert, Button, Divider, Form, Input, Modal, Select, Space, Typography } from 'antd'
import { Link } from 'react-router-dom'
import { oauthApi } from '@/shared/api/endpoints'
import { AuthShell } from '@/shared/ui'
import { describeOAuthError } from '@/shared/lib/oauth'
import type { LoginPayload } from '@/shared/types/api'
import { useLoginPage } from './use-login'
import type { MfaForm, OtpForm } from './use-login'

export function LoginPage() {
  const {
    oauthError,
    form,
    forgotOpen,
    resetOpen,
    devCode,
    forgotForm,
    resetForm,
    mfaChallenge,
    mfaForm,
    otpOpen,
    otpRequested,
    otpMessage,
    otpDevCode,
    otpForm,
    otpPending,
    loginMutation,
    mfaMutation,
    providersQuery,
    otpRequestMutation,
    otpVerifyMutation,
    forgotMutation,
    resetMutation,
    openForgotModal,
    closeForgotModal,
    openResetFromForgot,
    closeResetModal,
    openOtpModal,
    closeOtpModal,
    closeMfaModal,
    requestOtp,
    resendOtp,
    verifyOtp,
    submitLogin,
    submitMfa,
    submitForgot,
    submitReset,
  } = useLoginPage()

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
        <Form<LoginPayload> form={form} name="loginForm" layout="vertical" onFinish={submitLogin}>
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
        onCancel={closeMfaModal}
        closable={!mfaMutation.isPending}
        mask={{ closable: !mfaMutation.isPending }}
        keyboard={!mfaMutation.isPending}
        footer={null}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          Enter the 6-digit code from your authenticator app or one of your backup codes.
        </Typography.Paragraph>
        <Form<MfaForm> form={mfaForm} name="loginMfaForm" layout="vertical" onFinish={submitMfa}>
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
        <Form form={forgotForm} name="forgotPasswordForm" layout="vertical" onFinish={submitForgot}>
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
        <Form form={resetForm} name="resetPasswordForm" layout="vertical" onFinish={submitReset}>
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
