import type { TableProps } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { normalizeList } from '@/shared/lib/list'
import type { ListVersion } from '@/shared/lib/list'
import { DataTable } from './DataTable'
import type { DataTablePagination } from './DataTable'

export type TableQueryState<TResponse> = {
  data: TResponse | undefined
  error: unknown
  isLoading: boolean
  isFetching: boolean
  refetch: () => unknown
}

type VersionedDataTableProps<TResponse, TRow extends object> = {
  version?: ListVersion
  query: TableQueryState<TResponse>
  columns: ColumnsType<TRow>
  table: {
    pagination: Pick<DataTablePagination, 'page' | 'pageSize' | 'onChange'>
  }
  rowKey?: TableProps<TRow>['rowKey']
  scrollX?: number
  emptyText?: string
}

export function VersionedDataTable<TResponse, TRow extends object>({
  version = 'v1',
  query,
  columns,
  table,
  rowKey,
  scrollX,
  emptyText,
}: VersionedDataTableProps<TResponse, TRow>) {
  const { items, total } = normalizeList<TRow>(version, query.data)

  return (
    <DataTable
      columns={columns}
      dataSource={items}
      loading={query.isLoading || query.isFetching}
      error={query.error}
      onRetry={() => void query.refetch()}
      rowKey={rowKey}
      scrollX={scrollX}
      emptyText={emptyText}
      pagination={{ ...table.pagination, total }}
    />
  )
}
