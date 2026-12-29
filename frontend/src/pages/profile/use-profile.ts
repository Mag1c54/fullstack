import { useEffect, useRef, useState } from 'react'
import { Form } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { useSessionStore } from '@/entities/session/model'
import { authApi, mfaApi, oauthApi, usersApi } from '@/shared/api/endpoints'
import { useApiMutation } from '@/shared/hooks'
import type { DisableMfaPayload, MfaEnableResponse, MfaSetupResponse, UpdateProfilePayload } from '@/shared/types/api'

export function providerLabel(provider: string): string {
  if (provider === 'google') return 'Google'
  if (provider === 'yandex') return 'Yandex'
  return provider
}

export function useProfilePage() {
  const sessionUser = useSessionStore((s) => s.user)
  const setUser = useSessionStore((s) => s.setUser)
  const [searchParams, setSearchParams] = useSearchParams()
  const [oauthLinked] = useState(() => searchParams.get('oauthLinked'))
  const [oauthError] = useState(() => searchParams.get('oauthError'))
  const [form] = Form.useForm<UpdateProfilePayload>()
  const syncedUserIdRef = useRef<number | null>(null)

  useEffect(() => {
    if (!searchParams.has('oauthLinked') && !searchParams.has('oauthError')) return
    const next = new URLSearchParams(searchParams)
    next.delete('oauthLinked')
    next.delete('oauthError')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  const [mfaSetup, setMfaSetup] = useState<MfaSetupResponse | null>(null)
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null)
  const [disableOpen, setDisableOpen] = useState(false)
  const [mfaCodeForm] = Form.useForm<{ code: string }>()
  const [disableForm] = Form.useForm<DisableMfaPayload>()

  const meQuery = useQuery({
    queryKey: ['profile', 'me'],
    queryFn: usersApi.me,
  })

  const authMeQuery = useQuery({
    queryKey: ['profile', 'auth-me'],
    queryFn: authApi.me,
  })

  const mfaStatusQuery = useQuery({
    queryKey: ['profile', 'mfa-status'],
    queryFn: mfaApi.status,
    retry: false,
  })

  const oauthAccountsQuery = useQuery({
    queryKey: ['profile', 'oauth-accounts'],
    queryFn: oauthApi.accounts,
    retry: false,
  })

  const oauthProvidersQuery = useQuery({
    queryKey: ['oauth', 'providers'],
    queryFn: oauthApi.providers,
    retry: false,
  })

  const user = meQuery.data ?? sessionUser

  useEffect(() => {
    if (!user) return
    const isAnotherUser = syncedUserIdRef.current !== user.id
    if (isAnotherUser || !form.isFieldTouched('name')) {
      form.setFieldsValue({ name: user.name })
      syncedUserIdRef.current = user.id
    }
  }, [user, form])

  const updateMutation = useApiMutation({
    mutationFn: usersApi.updateMe,
    successMessage: 'Profile updated',
    invalidateKeys: [['profile']],
    onSuccess: (updated) => setUser(updated),
  })

  const setupMutation = useApiMutation<MfaSetupResponse, void>({
    mutationFn: () => mfaApi.setup(),
    successMessage: 'Scan the QR code and confirm a code',
    onSuccess: (data) => {
      setBackupCodes(null)
      setMfaSetup(data)
      mfaCodeForm.resetFields()
    },
  })

  const enableMutation = useApiMutation<MfaEnableResponse, string>({
    mutationFn: (code) => mfaApi.enable(code),
    successMessage: 'Two-factor authentication enabled',
    invalidateKeys: [['profile', 'mfa-status']],
    onSuccess: (data) => {
      setMfaSetup(null)
      setBackupCodes(data.backupCodes)
      mfaCodeForm.resetFields()
    },
  })

  const disableMutation = useApiMutation<{ success: true }, DisableMfaPayload>({
    mutationFn: mfaApi.disable,
    successMessage: 'Two-factor authentication disabled',
    invalidateKeys: [['profile', 'mfa-status']],
    onSuccess: () => {
      setDisableOpen(false)
      setBackupCodes(null)
      disableForm.resetFields()
    },
  })

  const unlinkMutation = useApiMutation<{ success: true }, string>({
    mutationFn: oauthApi.unlink,
    successMessage: 'OAuth account unlinked',
    invalidateKeys: [['profile', 'oauth-accounts']],
  })

  const linkMutation = useApiMutation<string, string>({
    mutationFn: oauthApi.link,
    successMessage: (_url, provider) => `Redirecting to ${providerLabel(provider)}...`,
    onSuccess: (url) => {
      window.location.assign(url)
    },
  })

  const accounts = oauthAccountsQuery.data ?? []
  const mfaEnabled = mfaStatusQuery.data?.enabled ?? false
  const passwordSet = meQuery.data?.passwordSet ?? sessionUser?.passwordSet
  const needsPasswordToDisable = passwordSet !== false
  const passwordRequirementLoading = passwordSet === undefined && meQuery.isLoading

  const cancelSetup = () => {
    setMfaSetup(null)
    mfaCodeForm.resetFields()
  }

  const closeDisable = () => {
    if (disableMutation.isPending) return
    setDisableOpen(false)
    disableForm.resetFields()
  }

  const submitDisable = (v: DisableMfaPayload) =>
    disableMutation.mutate({
      code: v.code.trim(),
      ...(needsPasswordToDisable && v.password ? { password: v.password } : {}),
    })

  return {
    oauthLinked,
    oauthError,
    form,
    mfaSetup,
    backupCodes,
    disableOpen,
    mfaCodeForm,
    disableForm,
    meQuery,
    authMeQuery,
    mfaStatusQuery,
    oauthAccountsQuery,
    oauthProvidersQuery,
    user,
    updateMutation,
    setupMutation,
    enableMutation,
    disableMutation,
    unlinkMutation,
    linkMutation,
    accounts,
    mfaEnabled,
    needsPasswordToDisable,
    passwordRequirementLoading,
    cancelSetup,
    closeDisable,
    setDisableOpen,
    submitDisable,
  }
}
