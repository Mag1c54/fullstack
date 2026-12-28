import { useQuery } from '@tanstack/react-query'
import type { TableProps } from 'antd'
import { smsApi } from '@/shared/api/endpoints'
import { useTableState } from '@/shared/hooks'
import { STATUS_COLORS } from '@/shared/lib/dictionaries'
import { formatDate } from '@/shared/lib/utils'
import { DataTable, StatusTag } from '@/shared/ui'
import type { SmsMessage } from '@/shared/types/api'

export function MessagesTab() {
  const table = useTableState('createdAt', 10)
  const params = { page: table.page, limit: table.limit }

  const listQuery = useQuery({
    queryKey: ['sms', 'messages', params],
    queryFn: () => smsApi.listMessages(params),
  })

  const columns: TableProps<SmsMessage>['columns'] = [
    { title: 'Phone', dataIndex: 'phone', width: 160 },
    { title: 'Text', dataIndex: 'text' },
    { title: 'Segments', dataIndex: 'segments', width: 90 },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 120,
      render: (value: string) => <StatusTag value={value} colors={STATUS_COLORS.delivery} />,
    },
    { title: 'Attempts', dataIndex: 'attempts', width: 90 },
    { title: 'Provider ID', dataIndex: 'providerMessageId', width: 160, render: (v: string | null) => v ?? '-' },
    { title: 'Error', dataIndex: 'error', render: (v: string | null) => v ?? '-' },
    {
      title: 'Created',
      dataIndex: 'createdAt',
      width: 180,
      render: (value: string) => formatDate(value),
    },
  ]

  return (
    <DataTable
      columns={columns}
      dataSource={listQuery.data?.data ?? []}
      loading={listQuery.isLoading || listQuery.isFetching}
      error={listQuery.error}
      onRetry={() => void listQuery.refetch()}
      scrollX={1300}
      pagination={{ ...table.pagination, total: listQuery.data?.meta.total ?? 0 }}
    />
  )
}
