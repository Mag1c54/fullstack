import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Form, Input, Spin, Typography } from 'antd'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { mfaApi, oauthApi } from '@/shared/api/endpoints'
import { setSession } from '@/entities/session/model'
import { getErrorMessage } from '@/shared/lib/utils'
import { AuthShell } from '@/shared/ui'
import type { AuthResponse } from '@/shared/types'

type MfaForm = { code: string }

export function OAuthCallbackPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const code = searchParams.get('code')
  const provider = searchParams.get('provider')
  const [error, setError] = useState<string | null>(() =>
    !code || !provider ? 'The OAuth callback is missing the code or provider parameter.' : null,
  )
  const [mfaChallenge, setMfaChallenge] = useState<string | null>(null)
  const [submittingMfa, setSubmittingMfa] = useState(false)
  const started = useRef(false)
  const [mfaForm] = Form.useForm<MfaForm>()

  const completeAuth = (data: AuthResponse) => {
    setSession({ user: data.user, accessToken: data.accessToken, refreshToken: data.refreshToken })
    navigate('/dashboard', { replace: true })
  }

  useEffect(() => {
    if (started.current) return
    started.current = true
    if (!code || !provider) return
    oauthApi
      .exchange(provider, code)
      .then((data) => {
        if ('mfaRequired' in data) {
          setMfaChallenge(data.challengeToken)
          return
        }
        setSession({ user: data.user, accessToken: data.accessToken, refreshToken: data.refreshToken })
        navigate('/dashboard', { replace: true })
      })
      .catch((e: unknown) => setError(getErrorMessage(e)))
  }, [code, provider, navigate])

  const submitMfa = async (rawCode: string) => {
    if (!mfaChallenge) return
    const trimmed = rawCode.trim()
    if (!trimmed) return
    setSubmittingMfa(true)
    setError(null)
    try {
      const data = await mfaApi.verify({ challengeToken: mfaChallenge, code: trimmed })
      setMfaChallenge(null)
      mfaForm.resetFields()
      completeAuth(data)
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setSubmittingMfa(false)
    }
  }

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
            <Button type="link" block style={{ marginTop: 8 }} onClick={() => navigate('/login', { replace: true })}>
              Back to sign in
            </Button>
          </Form>
        </>
      ) : error ? (
        <>
          <Alert type="error" showIcon message="Sign-in failed" description={error} style={{ marginBottom: 16 }} />
          <Button type="primary" block onClick={() => navigate('/login', { replace: true })}>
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
