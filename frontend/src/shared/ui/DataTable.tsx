import { Alert, Button, Card, Table } from 'antd'
import type { TableProps } from 'antd'
import { getErrorMessage } from '@/shared/lib/utils'

export type DataTablePagination = {
  page: number
  pageSize: number
  total: number
  onChange: (page: number, pageSize: number) => void
}

type DataTableProps<T extends object> = {
  columns: TableProps<T>['columns']
  dataSource: T[]
  loading?: boolean
  error?: unknown
  onRetry?: () => void
  rowKey?: TableProps<T>['rowKey']
  scrollX?: number
  emptyText?: string
  pagination?: DataTablePagination
}

export function DataTable<T extends object>({
  columns,
  dataSource,
  loading,
  error,
  onRetry,
  rowKey = 'id',
  scrollX,
  emptyText,
  pagination,
}: DataTableProps<T>) {
  return (
    <Card className="page-card">
      {error ? (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="Failed to load data"
          description={getErrorMessage(error)}
          action={
            onRetry ? (
              <Button size="small" onClick={onRetry}>
                Retry
              </Button>
            ) : undefined
          }
        />
      ) : null}
      <Table<T>
        rowKey={rowKey}
        columns={columns}
        dataSource={dataSource}
        loading={loading}
        scroll={scrollX ? { x: scrollX } : undefined}
        locale={emptyText ? { emptyText } : undefined}
        pagination={
          pagination
            ? {
                current: pagination.page,
                pageSize: pagination.pageSize,
                total: pagination.total,
                showSizeChanger: true,
                onChange: pagination.onChange,
              }
            : false
        }
      />
    </Card>
  )
}
