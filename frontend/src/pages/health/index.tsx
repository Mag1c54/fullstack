import { Button, Card, Col, Row, Space, Tag } from 'antd'
import { JsonPreview, PageHeader } from '@/shared/ui'
import { useHealthPage } from './use-health'

export function HealthPage() {
  const { info, health, redis, refreshAll } = useHealthPage()

  const renderCard = (title: string, path: string, query: typeof info) => (
    <Card
      className="page-card"
      title={title}
      extra={
        <Space>
          <Tag>{path}</Tag>
          <Button size="small" onClick={() => void query.refetch()} loading={query.isFetching}>
            Refetch
          </Button>
        </Space>
      }
    >
      <JsonPreview value={query.data} error={query.error} />
    </Card>
  )

  return (
    <>
      <PageHeader
        title="System / Health"
        subtitle="Version-neutral root and health endpoints."
        extra={
          <Button type="primary" onClick={refreshAll}>
            Refresh all
          </Button>
        }
      />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={8}>
          {renderCard('Service info', 'GET /', info)}
        </Col>
        <Col xs={24} lg={8}>
          {renderCard('Health', 'GET /health', health)}
        </Col>
        <Col xs={24} lg={8}>
          {renderCard('Redis health', 'GET /api/v1/health/redis', redis)}
        </Col>
      </Row>
    </>
  )
}
