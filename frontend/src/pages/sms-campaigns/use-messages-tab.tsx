import type { TableProps } from 'antd'
import { smsApi } from '@/shared/api/endpoints'
import { useTableQuery, useTableState } from '@/shared/hooks'
import { STATUS_COLORS } from '@/shared/lib/dictionaries'
import { formatDate } from '@/shared/lib/utils'
import { StatusTag } from '@/shared/ui'
import type { SmsMessage, SmsMessageListResponse } from '@/shared/types/api'

export function useMessagesTab() {
  const table = useTableState('createdAt', 10)

  const list = useTableQuery<SmsMessageListResponse, SmsMessage>({
    table,
    includeSort: false,
    queryKey: (params) => ['sms', 'messages', params],
    queryFn: (params) => smsApi.listMessages(params),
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

  return { table, list, columns }
}
