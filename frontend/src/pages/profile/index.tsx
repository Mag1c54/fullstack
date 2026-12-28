import { useEffect, useRef, useState } from 'react'
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Form,
  Input,
  Modal,
  Popconfirm,
  Row,
  Space,
  Tag,
  Typography,
} from 'antd'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { authApi, mfaApi, oauthApi, usersApi } from '@/shared/api/endpoints'
import { useSessionStore } from '@/entities/session/model'
import { useApiMutation } from '@/shared/hooks'
import { describeOAuthError } from '@/shared/lib/oauth'
import { formatDate } from '@/shared/lib/utils'
import { JsonPreview, PageHeader } from '@/shared/ui'
import type { DisableMfaPayload, MfaEnableResponse, MfaSetupResponse, UpdateProfilePayload } from '@/shared/types/api'

function providerLabel(provider: string): string {
  if (provider === 'google') return 'Google'
  if (provider === 'yandex') return 'Yandex'
  return provider
}

export function ProfilePage() {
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

  return (
    <>
      <PageHeader
        title="Profile"
        subtitle="GET/PATCH /api/v1/users/me and GET /api/v1/auth/me. Backend allows updating only name."
      />
      {oauthLinked && (
        <Alert
          type="success"
          showIcon
          style={{ marginBottom: 16 }}
          message={`${providerLabel(oauthLinked)} linked`}
          description="You can now sign in with this provider."
        />
      )}
      {oauthError && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="OAuth linking failed"
          description={describeOAuthError(oauthError)}
        />
      )}
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={10}>
          <Card className="page-card" title="Current profile" loading={meQuery.isLoading}>
            <Descriptions column={1} size="small">
              <Descriptions.Item label="ID">{user?.id}</Descriptions.Item>
              <Descriptions.Item label="Name">{user?.name}</Descriptions.Item>
              <Descriptions.Item label="Email">{user?.email}</Descriptions.Item>
              <Descriptions.Item label="Phone">{user?.phone ?? '-'}</Descriptions.Item>
              <Descriptions.Item label="Role">
                <Tag>{user?.role}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Active">{user?.isActive ? 'yes' : 'no'}</Descriptions.Item>
              <Descriptions.Item label="Password set">{user?.passwordSet === false ? 'no' : 'yes'}</Descriptions.Item>
              <Descriptions.Item label="Created">{formatDate(user?.createdAt)}</Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>
        <Col xs={24} lg={14}>
          <Card className="page-card" title="Update profile">
            <Form form={form} layout="vertical" onFinish={(v) => updateMutation.mutate(v)}>
              <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
                <Input placeholder={user?.name} />
              </Form.Item>
              <Button type="primary" htmlType="submit" loading={updateMutation.isPending}>
                Save changes
              </Button>
            </Form>
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card
            className="page-card"
            title="Two-factor authentication"
            loading={mfaStatusQuery.isLoading}
            extra={mfaEnabled ? <Tag color="green">Enabled</Tag> : <Tag>Disabled</Tag>}
          >
            {mfaSetup ? (
              <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
                  Scan this QR code with an authenticator app or enter the secret manually, then confirm a 6-digit code.
                </Typography.Paragraph>
                <img src={mfaSetup.qrCodeDataUrl} alt="MFA QR code" width={180} height={180} />
                <Typography.Paragraph copyable={{ text: mfaSetup.secret }} style={{ marginBottom: 0 }}>
                  Secret: <Typography.Text code>{mfaSetup.secret}</Typography.Text>
                </Typography.Paragraph>
                <Form form={mfaCodeForm} layout="inline" onFinish={(v) => enableMutation.mutate(v.code.trim())}>
                  <Form.Item
                    name="code"
                    rules={[{ required: true, pattern: /^\d{6}$/, message: 'Enter a 6-digit code' }]}
                  >
                    <Input placeholder="123456" maxLength={6} autoComplete="one-time-code" />
                  </Form.Item>
                  <Form.Item>
                    <Button type="primary" htmlType="submit" loading={enableMutation.isPending}>
                      Confirm & enable
                    </Button>
                  </Form.Item>
                  <Form.Item>
                    <Button
                      onClick={() => {
                        setMfaSetup(null)
                        mfaCodeForm.resetFields()
                      }}
                    >
                      Cancel
                    </Button>
                  </Form.Item>
                </Form>
              </Space>
            ) : mfaEnabled ? (
              <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                <Typography.Paragraph style={{ marginBottom: 0 }}>
                  MFA is active. Signing in now requires a TOTP code or a backup code.
                </Typography.Paragraph>
                {backupCodes && (
                  <Alert
                    type="warning"
                    showIcon
                    message="Backup codes (shown once — store them safely)"
                    description={
                      <Space wrap>
                        {backupCodes.map((code) => (
                          <Typography.Text key={code} code>
                            {code}
                          </Typography.Text>
                        ))}
                      </Space>
                    }
                  />
                )}
                <Button danger loading={passwordRequirementLoading} onClick={() => setDisableOpen(true)}>
                  Disable MFA
                </Button>
              </Space>
            ) : (
              <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                <Typography.Paragraph style={{ marginBottom: 0 }}>
                  Protect your account with an authenticator app (TOTP via otplib).
                </Typography.Paragraph>
                {backupCodes && (
                  <Alert
                    type="warning"
                    showIcon
                    message="Backup codes (shown once — store them safely)"
                    description={
                      <Space wrap>
                        {backupCodes.map((code) => (
                          <Typography.Text key={code} code>
                            {code}
                          </Typography.Text>
                        ))}
                      </Space>
                    }
                  />
                )}
                <Button type="primary" loading={setupMutation.isPending} onClick={() => setupMutation.mutate()}>
                  Set up MFA
                </Button>
              </Space>
            )}
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card className="page-card" title="Linked sign-in accounts" loading={oauthAccountsQuery.isLoading}>
            {accounts.length === 0 ? (
              <Typography.Paragraph type="secondary">
                No OAuth accounts linked yet. Connect a provider to sign in with it later.
              </Typography.Paragraph>
            ) : (
              <Space direction="vertical" style={{ width: '100%' }}>
                {accounts.map((account) => (
                  <div
                    key={account.provider}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
                  >
                    <Space wrap>
                      <Tag color="blue">{providerLabel(account.provider)}</Tag>
                      <span>{account.email ?? '-'}</span>
                      <Typography.Text type="secondary">linked {formatDate(account.createdAt)}</Typography.Text>
                    </Space>
                    <Popconfirm
                      title={`Unlink ${providerLabel(account.provider)}?`}
                      description="You will no longer be able to sign in with this provider."
                      onConfirm={() => unlinkMutation.mutate(account.provider)}
                      okText="Unlink"
                      cancelText="Cancel"
                    >
                      <Button
                        size="small"
                        danger
                        loading={unlinkMutation.isPending && unlinkMutation.variables === account.provider}
                      >
                        Unlink
                      </Button>
                    </Popconfirm>
                  </div>
                ))}
              </Space>
            )}
            <div style={{ marginTop: 16 }}>
              <Typography.Text strong>Connect a provider</Typography.Text>
              <Space wrap style={{ marginTop: 8 }}>
                {(oauthProvidersQuery.data ?? []).map((item) => {
                  const linked = accounts.some((account) => account.provider === item.provider)
                  return (
                    <Button
                      key={item.provider}
                      disabled={!item.enabled || linked}
                      loading={linkMutation.isPending && linkMutation.variables === item.provider}
                      onClick={() => linkMutation.mutate(item.provider)}
                    >
                      {linked ? 'Linked' : `Link ${providerLabel(item.provider)}`}
                      {!item.enabled ? ' (not configured)' : ''}
                    </Button>
                  )
                })}
              </Space>
            </div>
          </Card>
        </Col>

        <Col span={24}>
          <Card className="page-card" title="Raw GET /api/v1/auth/me" loading={authMeQuery.isLoading}>
            <JsonPreview value={authMeQuery.data} error={authMeQuery.error} />
          </Card>
        </Col>
      </Row>

      <Modal
        title="Disable two-factor authentication"
        open={disableOpen}
        onCancel={() => {
          if (!disableMutation.isPending) {
            setDisableOpen(false)
            disableForm.resetFields()
          }
        }}
        closable={!disableMutation.isPending}
        mask={{ closable: !disableMutation.isPending }}
        keyboard={!disableMutation.isPending}
        footer={null}
        destroyOnHidden
      >
        <Form<DisableMfaPayload>
          form={disableForm}
          layout="vertical"
          onFinish={(v) =>
            disableMutation.mutate({
              code: v.code.trim(),
              ...(needsPasswordToDisable && v.password ? { password: v.password } : {}),
            })
          }
        >
          {needsPasswordToDisable && (
            <Form.Item name="password" label="Password" rules={[{ required: true }]}>
              <Input.Password autoComplete="current-password" />
            </Form.Item>
          )}
          <Form.Item name="code" label="Authentication or backup code" rules={[{ required: true }]}>
            <Input autoComplete="one-time-code" />
          </Form.Item>
          <Button danger type="primary" htmlType="submit" block loading={disableMutation.isPending}>
            Disable MFA
          </Button>
        </Form>
      </Modal>
    </>
  )
}
