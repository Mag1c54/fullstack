import { App, Button, Card, Col, Row, Space, Tag } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { systemApi } from '@/shared/api/endpoints'
import { JsonPreview, PageHeader } from '@/shared/ui'

export function HealthPage() {
  const { message } = App.useApp()

  const info = useQuery({ queryKey: ['system-info'], queryFn: systemApi.info })
  const health = useQuery({ queryKey: ['system-health'], queryFn: systemApi.health })
  const redis = useQuery({ queryKey: ['system-health-redis'], queryFn: systemApi.healthRedis, retry: false })

  const refreshAll = () => {
    void info.refetch()
    void health.refetch()
    void redis.refetch()
    message.success('Refetched')
  }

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
