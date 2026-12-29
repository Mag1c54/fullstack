import { useState } from 'react'
import { Form } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { setSession } from '@/entities/session/model'
import { authApi, mfaApi, oauthApi, otpApi } from '@/shared/api/endpoints'
import { useApiMutation } from '@/shared/hooks'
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

export type ForgotForm = { email: string }
export type ResetForm = { email: string; code: string; newPassword: string }
export type MfaForm = { code: string }
export type OtpForm = { channel: OtpChannel; email: string; code?: string }

export function useLoginPage() {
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

  const closeMfaModal = () => {
    if (mfaMutation.isPending) return
    setMfaChallenge(null)
    mfaForm.resetFields()
  }

  const submitLogin = (values: LoginPayload) => loginMutation.mutate(values)
  const submitMfa = (values: MfaForm) => {
    if (!mfaChallenge) return
    mfaMutation.mutate({ challengeToken: mfaChallenge, code: values.code.trim() })
  }
  const submitForgot = (values: ForgotPasswordPayload) => forgotMutation.mutate(values)
  const submitReset = (values: ResetForm) => resetMutation.mutate(values)

  return {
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
  }
}
