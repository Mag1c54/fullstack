import { useEffect } from 'react'
import { Button, Card, Col, Descriptions, Form, Input, Row, Tag } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { authApi, usersApi } from '@/shared/api/endpoints'
import { useSessionStore } from '@/entities/session/model'
import { useApiMutation } from '@/shared/hooks'
import { formatDate } from '@/shared/lib/utils'
import { JsonPreview, PageHeader } from '@/shared/ui'
import type { UpdateProfilePayload } from '@/shared/types/api'

export function ProfilePage() {
  const sessionUser = useSessionStore((s) => s.user)
  const setUser = useSessionStore((s) => s.setUser)
  const [form] = Form.useForm<UpdateProfilePayload>()

  const meQuery = useQuery({
    queryKey: ['profile', 'me'],
    queryFn: usersApi.me,
  })

  const authMeQuery = useQuery({
    queryKey: ['profile', 'auth-me'],
    queryFn: authApi.me,
  })

  const user = meQuery.data ?? sessionUser

  useEffect(() => {
    if (user) {
      form.setFieldsValue({ name: user.name })
    }
  }, [user, form])

  const updateMutation = useApiMutation({
    mutationFn: usersApi.updateMe,
    successMessage: 'Profile updated',
    invalidateKeys: [['profile']],
    onSuccess: (updated) => setUser(updated),
  })

  return (
    <>
      <PageHeader
        title="Profile"
        subtitle="GET/PATCH /api/v1/users/me and GET /api/v1/auth/me. Backend allows updating only name."
      />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={10}>
          <Card className="page-card" title="Current profile" loading={meQuery.isLoading}>
            <Descriptions column={1} size="small">
              <Descriptions.Item label="ID">{user?.id}</Descriptions.Item>
              <Descriptions.Item label="Name">{user?.name}</Descriptions.Item>
              <Descriptions.Item label="Email">{user?.email}</Descriptions.Item>
              <Descriptions.Item label="Role">
                <Tag>{user?.role}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Active">{user?.isActive ? 'yes' : 'no'}</Descriptions.Item>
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
        <Col span={24}>
          <Card className="page-card" title="Raw GET /api/v1/auth/me" loading={authMeQuery.isLoading}>
            <JsonPreview value={authMeQuery.data} error={authMeQuery.error} />
          </Card>
        </Col>
      </Row>
    </>
  )
}
