import { Card, Space } from 'antd'
import type { PropsWithChildren } from 'react'

export function FilterBar({ children }: PropsWithChildren) {
  return (
    <Card className="page-card mb-16">
      <Space wrap>{children}</Space>
    </Card>
  )
}
