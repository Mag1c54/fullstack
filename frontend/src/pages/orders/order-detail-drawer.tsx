import { Alert, Button, Drawer, Popconfirm, Space, Spin, Table, Typography } from 'antd'
import { STATUS_COLORS } from '@/shared/lib/dictionaries'
import { formatDate, formatMinorMoney, formatMoney, getErrorMessage } from '@/shared/lib/utils'
import { JsonPreview, StatusTag } from '@/shared/ui'
import type { Payment } from '@/shared/types/api'
import type { OrdersPageModel } from './use-orders'

type OrderDetailDrawerProps = Pick<
  OrdersPageModel,
  | 'detailDrawer'
  | 'paymentsQuery'
  | 'createPaymentMutation'
  | 'confirmMockMutation'
  | 'refundPaymentMutation'
  | 'isStaff'
>

export function OrderDetailDrawer({
  detailDrawer,
  paymentsQuery,
  createPaymentMutation,
  confirmMockMutation,
  refundPaymentMutation,
  isStaff,
}: OrderDetailDrawerProps) {
  const detail = detailDrawer.detail

  return (
    <Drawer
      title={detail ? `Order #${detail.id}` : 'Order'}
      open={detailDrawer.open}
      onClose={detailDrawer.close}
      size={680}
    >
      {detailDrawer.loading && !detail ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '32px 0' }}>
          <Spin />
        </div>
      ) : detailDrawer.error ? (
        <Alert
          type="error"
          showIcon
          message="Failed to load order"
          description={detailDrawer.error}
          action={
            <Button size="small" onClick={() => void detailDrawer.refresh()}>
              Retry
            </Button>
          }
        />
      ) : detail ? (
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <div className="kv">
            <span className="k">Order number</span>
            <span>{detail.orderNumber}</span>
            <span className="k">Status</span>
            <span>
              <StatusTag value={detail.status} colors={STATUS_COLORS.order} />
            </span>
            <span className="k">Total</span>
            <span>{formatMoney(detail.total)}</span>
            <span className="k">User ID</span>
            <span>{detail.userId}</span>
            <span className="k">Address</span>
            <span>{detail.shippingAddress}</span>
            <span className="k">Notes</span>
            <span>{detail.notes ?? '-'}</span>
            <span className="k">Created</span>
            <span>{formatDate(detail.createdAt)}</span>
          </div>
          <Table
            rowKey="id"
            size="small"
            pagination={false}
            scroll={{ x: 520 }}
            dataSource={detail.items}
            columns={[
              {
                title: 'Product',
                dataIndex: 'productName',
                render: (_: unknown, r) => `${r.productName} (${r.productSku})`,
              },
              { title: 'Qty', dataIndex: 'quantity', width: 70 },
              {
                title: 'Unit price',
                dataIndex: 'unitPrice',
                render: (v: number | string) => formatMoney(v),
              },
            ]}
          />
          <div>
            <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 8 }}>
              <Typography.Text strong>Payments</Typography.Text>
              {detail.status === 'pending' && (
                <Button
                  type="primary"
                  size="small"
                  loading={createPaymentMutation.isPending}
                  onClick={() => createPaymentMutation.mutate(detail.id)}
                >
                  Pay order
                </Button>
              )}
            </Space>
            {paymentsQuery.isError && (
              <Alert
                type="error"
                showIcon
                style={{ marginBottom: 8 }}
                message="Failed to load payments"
                description={getErrorMessage(paymentsQuery.error)}
                action={
                  <Button size="small" onClick={() => void paymentsQuery.refetch()}>
                    Retry
                  </Button>
                }
              />
            )}
            <Table<Payment>
              rowKey="id"
              size="small"
              pagination={false}
              scroll={{ x: 640 }}
              loading={paymentsQuery.isLoading || paymentsQuery.isFetching}
              dataSource={paymentsQuery.data?.data ?? []}
              locale={{ emptyText: 'No payments yet' }}
              columns={[
                {
                  title: 'Status',
                  dataIndex: 'status',
                  render: (value: string) => <StatusTag value={value} colors={STATUS_COLORS.payment} />,
                },
                {
                  title: 'Amount',
                  dataIndex: 'amountMinor',
                  render: (value: number, record) => formatMinorMoney(value, record.currency),
                },
                { title: 'Provider', dataIndex: 'provider', width: 100 },
                {
                  title: 'Actions',
                  key: 'actions',
                  render: (_: unknown, payment) => (
                    <Space size="small" wrap>
                      {payment.confirmationUrl && payment.provider !== 'mock' && (
                        <Button size="small" href={payment.confirmationUrl} target="_blank" rel="noreferrer">
                          Pay
                        </Button>
                      )}
                      {payment.provider === 'mock' &&
                        (payment.status === 'pending' || payment.status === 'waiting_for_capture') && (
                          <Button
                            size="small"
                            type="primary"
                            loading={confirmMockMutation.isPending && confirmMockMutation.variables === payment.id}
                            onClick={() => confirmMockMutation.mutate(payment.id)}
                          >
                            Confirm (mock)
                          </Button>
                        )}
                      {isStaff && (payment.status === 'succeeded' || payment.status === 'partially_refunded') && (
                        <Popconfirm
                          title="Refund this payment in full?"
                          onConfirm={() => refundPaymentMutation.mutate(payment.id)}
                          okText="Refund"
                          cancelText="Cancel"
                        >
                          <Button
                            size="small"
                            danger
                            loading={refundPaymentMutation.isPending && refundPaymentMutation.variables === payment.id}
                          >
                            Refund
                          </Button>
                        </Popconfirm>
                      )}
                    </Space>
                  ),
                },
              ]}
            />
          </div>
          <JsonPreview value={detail} />
        </Space>
      ) : null}
    </Drawer>
  )
}
