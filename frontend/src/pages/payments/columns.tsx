import { Button, Space } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { STATUS_COLORS } from '@/shared/lib/dictionaries'
import { formatDate, formatMinorMoney } from '@/shared/lib/utils'
import { StatusTag } from '@/shared/ui'
import type { Payment } from '@/shared/types/api'

export type PaymentColumnActions = {
  isStaff: boolean
  isConfirming: (id: string) => boolean
  onView: (id: string) => void
  onConfirm: (id: string) => void
  onRefund: (payment: Payment) => void
}

function canRefund(isStaff: boolean, payment: Payment) {
  return isStaff && (payment.status === 'succeeded' || payment.status === 'partially_refunded')
}

function canMockConfirm(payment: Payment) {
  return payment.provider === 'mock' && (payment.status === 'pending' || payment.status === 'waiting_for_capture')
}

export function paymentColumns({
  isStaff,
  isConfirming,
  onView,
  onConfirm,
  onRefund,
}: PaymentColumnActions): ColumnsType<Payment> {
  return [
    { title: 'Order', dataIndex: 'orderId', width: 90 },
    {
      title: 'Amount',
      dataIndex: 'amountMinor',
      width: 140,
      render: (value: number, record) => formatMinorMoney(value, record.currency),
    },
    { title: 'Provider', dataIndex: 'provider', width: 110 },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 170,
      render: (value: string) => <StatusTag value={value} colors={STATUS_COLORS.payment} />,
    },
    {
      title: 'Paid at',
      dataIndex: 'paidAt',
      width: 180,
      render: (value: string | null) => (value ? formatDate(value) : '-'),
    },
    {
      title: 'Created',
      dataIndex: 'createdAt',
      width: 180,
      render: (value: string) => formatDate(value),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 260,
      render: (_: unknown, record) => (
        <Space size="small" wrap>
          <Button size="small" onClick={() => onView(record.id)}>
            View
          </Button>
          {canMockConfirm(record) && (
            <Button size="small" type="primary" loading={isConfirming(record.id)} onClick={() => onConfirm(record.id)}>
              Confirm (mock)
            </Button>
          )}
          {canRefund(isStaff, record) && (
            <Button size="small" danger onClick={() => onRefund(record)}>
              Refund
            </Button>
          )}
        </Space>
      ),
    },
  ]
}
