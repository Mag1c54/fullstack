import { useState } from 'react'
import { Button, DatePicker, Drawer, Input, InputNumber, Popconfirm, Select, Space, Table, Typography } from 'antd'
import { useQuery } from '@tanstack/react-query'
import type { Dayjs } from 'dayjs'
import { ordersApi, paymentsApi } from '@/shared/api/endpoints'
import { usePermissions } from '@/entities/session/model'
import { OrderFormModal, type OrderFormValues } from '@/features/order-form'
import { useApiMutation, useDebouncedValue, useDetailDrawer, useEditorModal, useTableState } from '@/shared/hooks'
import { ORDER_STATUS_OPTIONS, STATUS_COLORS } from '@/shared/lib/dictionaries'
import { createIdempotencyKey, formatDate, formatMinorMoney, formatMoney, toDateRangeParams } from '@/shared/lib/utils'
import { DataTable, FilterBar, JsonPreview, PageHeader, SortControls, StatusTag } from '@/shared/ui'
import type { OrderStatus, Payment } from '@/shared/types/api'
import { orderColumns } from './columns'

const sortOptions = [
  { value: 'createdAt', label: 'Created' },
  { value: 'total', label: 'Total' },
  { value: 'status', label: 'Status' },
  { value: 'orderNumber', label: 'Order #' },
]

export function OrdersPage() {
  const { canWrite: isStaff } = usePermissions()
  const table = useTableState()
  const editor = useEditorModal<OrderFormValues>()
  const detailDrawer = useDetailDrawer(ordersApi.get)
  const detail = detailDrawer.detail

  const [statusFilter, setStatusFilter] = useState<OrderStatus>()
  const [userIdFilter, setUserIdFilter] = useState<number>()
  const [search, setSearch] = useState('')
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null)
  const debouncedSearch = useDebouncedValue(search)

  const params = {
    page: table.page,
    limit: table.limit,
    status: statusFilter,
    userId: userIdFilter,
    search: debouncedSearch.trim() || undefined,
    ...toDateRangeParams(range),
    sortBy: table.sortBy,
    order: table.order,
  }

  const listQuery = useQuery({
    queryKey: ['orders', params],
    queryFn: () => ordersApi.list(params),
  })

  const createMutation = useApiMutation({
    mutationFn: ordersApi.create,
    successMessage: 'Order created',
    invalidateKeys: [['orders'], ['products']],
    onSuccess: editor.closeAfterSave,
  })

  const statusMutation = useApiMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) => ordersApi.updateStatus(id, status),
    successMessage: 'Status updated',
    invalidateKeys: [['orders'], ['products']],
  })

  const cancelMutation = useApiMutation({
    mutationFn: ordersApi.cancel,
    successMessage: 'Order cancelled',
    invalidateKeys: [['orders'], ['products']],
  })

  const paymentsQuery = useQuery({
    queryKey: ['payments', 'order', detail?.id ?? 0],
    queryFn: () => paymentsApi.list({ orderId: detail?.id, limit: 50 }),
    enabled: detailDrawer.open && detail !== null,
  })

  const createPaymentMutation = useApiMutation({
    mutationFn: (orderId: number) => paymentsApi.create({ orderId }, createIdempotencyKey()),
    successMessage: (payment) =>
      payment.provider === 'mock'
        ? `Payment created (${payment.status})`
        : 'Payment created — continue on the payment page',
    invalidateKeys: [['payments'], ['orders']],
  })

  const confirmMockMutation = useApiMutation({
    mutationFn: paymentsApi.confirmMock,
    successMessage: 'Payment confirmed',
    invalidateKeys: [['payments'], ['orders'], ['notifications']],
  })

  const refundPaymentMutation = useApiMutation({
    mutationFn: (paymentId: string) => paymentsApi.refund(paymentId, {}, createIdempotencyKey()),
    successMessage: 'Refund created',
    invalidateKeys: [['payments']],
  })

  const resetFilters = () => {
    setStatusFilter(undefined)
    setUserIdFilter(undefined)
    setSearch('')
    setRange(null)
    table.resetPage()
  }

  const columns = orderColumns({
    isStaff,
    onView: (id) => void detailDrawer.openDetail(id),
    onStatusChange: (id, status) => statusMutation.mutate({ id, status }),
    onCancel: (id) => cancelMutation.mutate(id),
  })

  return (
    <>
      <PageHeader
        title="Orders"
        subtitle="Ownership rules, status transitions and transactional stock changes."
        extra={
          <Button type="primary" onClick={() => editor.openCreate({ items: [{ productId: 1, quantity: 1 }] })}>
            Create order
          </Button>
        }
      />

      <FilterBar>
        <Input.Search
          placeholder="Search order # / customer"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            table.resetPage()
          }}
          allowClear
          style={{ width: 240 }}
        />
        <Select
          placeholder="Status"
          allowClear
          options={ORDER_STATUS_OPTIONS}
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v)
            table.resetPage()
          }}
          style={{ width: 150 }}
        />
        {isStaff && (
          <InputNumber
            placeholder="User ID"
            min={1}
            value={userIdFilter}
            onChange={(v) => {
              setUserIdFilter(v ?? undefined)
              table.resetPage()
            }}
            style={{ width: 110 }}
          />
        )}
        <DatePicker.RangePicker
          value={range}
          onChange={(v) => {
            setRange(v as [Dayjs | null, Dayjs | null] | null)
            table.resetPage()
          }}
        />
        <SortControls
          options={sortOptions}
          sortBy={table.sortBy}
          order={table.order}
          onSortByChange={table.setSortBy}
          onOrderChange={table.setOrder}
        />
        <Button onClick={resetFilters}>Reset</Button>
      </FilterBar>

      <DataTable
        columns={columns}
        dataSource={listQuery.data?.data ?? []}
        loading={listQuery.isLoading}
        scrollX={1100}
        pagination={{ ...table.pagination, total: listQuery.data?.meta.total ?? 0 }}
      />

      <OrderFormModal
        open={editor.open}
        form={editor.form}
        loading={createMutation.isPending}
        onCancel={editor.close}
        onSubmit={(values) => createMutation.mutate(values)}
      />

      <Drawer
        title={detail ? `Order #${detail.id}` : 'Order'}
        open={detailDrawer.open}
        onClose={detailDrawer.close}
        width={680}
      >
        {detail && (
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
              <Table<Payment>
                rowKey="id"
                size="small"
                pagination={false}
                loading={paymentsQuery.isLoading}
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
                              loading={
                                refundPaymentMutation.isPending && refundPaymentMutation.variables === payment.id
                              }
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
        )}
      </Drawer>
    </>
  )
}
