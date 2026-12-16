import { Card, Statistic } from 'antd'

type StatCardProps = {
  title: string
  value?: number
  loading?: boolean
}

export function StatCard({ title, value, loading }: StatCardProps) {
  return (
    <Card className="page-card stat-card">
      <Statistic title={title} value={value} loading={loading} />
    </Card>
  )
}
