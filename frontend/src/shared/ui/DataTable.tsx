import { Card, Table } from 'antd'
import type { TableProps } from 'antd'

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
  rowKey?: TableProps<T>['rowKey']
  scrollX?: number
  pagination?: DataTablePagination
}

export function DataTable<T extends object>({
  columns,
  dataSource,
  loading,
  rowKey = 'id',
  scrollX,
  pagination,
}: DataTableProps<T>) {
  return (
    <Card className="page-card">
      <Table<T>
        rowKey={rowKey}
        columns={columns}
        dataSource={dataSource}
        loading={loading}
        scroll={scrollX ? { x: scrollX } : undefined}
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
