import { Alert, Button, Form, Input, Spin, Typography } from 'antd'
import { AuthShell } from '@/shared/ui'
import { useOAuthCallback } from './use-oauth-callback'
import type { MfaForm } from './use-oauth-callback'

export function OAuthCallbackPage() {
  const { error, mfaChallenge, submittingMfa, mfaForm, submitMfa, goToLogin } = useOAuthCallback()

  return (
    <AuthShell
      title="OAuth sign-in"
      subtitle={
        mfaChallenge
          ? 'Enter your two-factor authentication code to finish signing in'
          : 'Exchanging the one-time code for a session'
      }
    >
      {mfaChallenge ? (
        <>
          {error && (
            <Alert
              type="error"
              showIcon
              message="Verification failed"
              description={error}
              style={{ marginBottom: 16 }}
            />
          )}
          <Typography.Paragraph type="secondary">
            Enter the 6-digit code from your authenticator app or one of your backup codes.
          </Typography.Paragraph>
          <Form<MfaForm> form={mfaForm} layout="vertical" onFinish={(values) => void submitMfa(values.code)}>
            <Form.Item name="code" label="Authentication code" rules={[{ required: true }]}>
              <Input autoComplete="one-time-code" placeholder="123456" maxLength={16} />
            </Form.Item>
            <Button type="primary" htmlType="submit" block loading={submittingMfa}>
              Verify
            </Button>
            <Button type="link" block style={{ marginTop: 8 }} onClick={goToLogin}>
              Back to sign in
            </Button>
          </Form>
        </>
      ) : error ? (
        <>
          <Alert type="error" showIcon message="Sign-in failed" description={error} style={{ marginBottom: 16 }} />
          <Button type="primary" block onClick={goToLogin}>
            Back to sign in
          </Button>
        </>
      ) : (
        <div style={{ textAlign: 'center', padding: '24px 0' }}>
          <Spin size="large" />
          <Typography.Paragraph type="secondary" style={{ marginTop: 16, marginBottom: 0 }}>
            Completing sign-in...
          </Typography.Paragraph>
        </div>
      )}
    </AuthShell>
  )
}
