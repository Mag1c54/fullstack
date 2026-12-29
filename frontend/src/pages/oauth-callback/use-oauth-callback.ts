import { useEffect, useRef, useState } from 'react'
import { Form } from 'antd'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { setSession } from '@/entities/session/model'
import { mfaApi, oauthApi } from '@/shared/api/endpoints'
import { getErrorMessage } from '@/shared/lib/utils'
import type { AuthResponse } from '@/shared/types'

export type MfaForm = { code: string }

export function useOAuthCallback() {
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

  const goToLogin = () => navigate('/login', { replace: true })

  return {
    error,
    mfaChallenge,
    submittingMfa,
    mfaForm,
    submitMfa,
    goToLogin,
  }
}
