import { Card, Col, Descriptions, Row, Space, Tag, Typography } from 'antd'
import { formatDate } from '@/shared/lib/utils'
import { PageHeader, StatCard } from '@/shared/ui'
import { useDashboardPage } from './use-dashboard'

export function DashboardPage() {
  const { user, isAdmin, info, health, products, orders, tasks, departments, users } = useDashboardPage()

  return (
    <>
      <PageHeader
        title={`Welcome, ${user?.name ?? 'User'}`}
        subtitle="Template console for exercising every backend endpoint."
        extra={<Tag color="blue">{user?.role}</Tag>}
      />

      <Row gutter={[16, 16]} className="mb-24">
        <Col xs={12} md={6}>
          <StatCard title="Products" value={products.data?.meta.total} loading={products.isLoading} />
        </Col>
        <Col xs={12} md={6}>
          <StatCard title="Orders" value={orders.data?.meta.total} loading={orders.isLoading} />
        </Col>
        <Col xs={12} md={6}>
          <StatCard title="Tasks" value={tasks.data?.meta.total} loading={tasks.isLoading} />
        </Col>
        <Col xs={12} md={6}>
          <StatCard title="Departments" value={departments.data?.meta.total} loading={departments.isLoading} />
        </Col>
        {isAdmin && (
          <Col xs={12} md={6}>
            <StatCard title="Users" value={users.data?.meta.total} loading={users.isLoading} />
          </Col>
        )}
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card
            className="page-card"
            title="Service"
            extra={
              health.isError ? <Tag color="red">unhealthy</Tag> : health.data ? <Tag color="green">healthy</Tag> : null
            }
          >
            <Descriptions column={1} size="small">
              <Descriptions.Item label="Name">{info.data?.name ?? '-'}</Descriptions.Item>
              <Descriptions.Item label="Version">{info.data?.version ?? '-'}</Descriptions.Item>
              <Descriptions.Item label="Versions">
                {Array.isArray(info.data?.versions) ? info.data.versions.join(', ') : '-'}
              </Descriptions.Item>
              <Descriptions.Item label="Docs">{info.data?.documentation ?? '-'}</Descriptions.Item>
              <Descriptions.Item label="Database">{health.data?.database ?? '-'}</Descriptions.Item>
              <Descriptions.Item label="Redis">{health.data?.redis ?? '-'}</Descriptions.Item>
              <Descriptions.Item label="S3">{health.data?.s3 ?? '-'}</Descriptions.Item>
              <Descriptions.Item label="Uptime">
                {typeof health.data?.uptimeSeconds === 'number'
                  ? `${Math.floor(health.data.uptimeSeconds / 60)} min`
                  : '-'}
              </Descriptions.Item>
            </Descriptions>
            <Space direction="vertical" size={0}>
              <Typography.Text type="secondary">GET /health</Typography.Text>
              <Typography.Text type="secondary">GET /api/v1/health/redis</Typography.Text>
            </Space>
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card className="page-card" title="Session">
            <Descriptions column={1} size="small">
              <Descriptions.Item label="User">{user?.name}</Descriptions.Item>
              <Descriptions.Item label="Email">{user?.email}</Descriptions.Item>
              <Descriptions.Item label="Role">{user?.role}</Descriptions.Item>
              <Descriptions.Item label="Active">{user?.isActive ? 'yes' : 'no'}</Descriptions.Item>
              <Descriptions.Item label="Created">{formatDate(user?.createdAt)}</Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>
      </Row>
    </>
  )
}
