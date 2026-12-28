import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Drawer, Form, Input, InputNumber, Modal, Select, Space, Spin, Typography } from 'antd'
import type { TableProps } from 'antd'
import { paymentsApi } from '@/shared/api/endpoints'
import { usePermissions } from '@/entities/session/model'
import { useApiMutation, useTableState } from '@/shared/hooks'
import { PAYMENT_STATUS_OPTIONS, STATUS_COLORS } from '@/shared/lib/dictionaries'
import { createIdempotencyKey, formatDate, formatMinorMoney, getErrorMessage } from '@/shared/lib/utils'
import { DataTable, FilterBar, JsonPreview, PageHeader, StatusTag } from '@/shared/ui'
import type { Payment, PaymentStatus, RefundPaymentPayload } from '@/shared/types/api'

type RefundForm = { amountMajor?: number; reason?: string }

export function PaymentsPage() {
  const { canWrite: isStaff } = usePermissions()
  const table = useTableState('createdAt', 10)
  const [statusFilter, setStatusFilter] = useState<PaymentStatus>()
  const [orderIdFilter, setOrderIdFilter] = useState<number>()
  const [detailId, setDetailId] = useState<string | null>(null)
  const [refundPayment, setRefundPayment] = useState<Payment | null>(null)
  const [refundForm] = Form.useForm<RefundForm>()

  const params = {
    page: table.page,
    limit: table.limit,
    status: statusFilter,
    orderId: orderIdFilter,
  }

  const listQuery = useQuery({
    queryKey: ['payments', 'list', params],
    queryFn: () => paymentsApi.list(params),
  })

  const detailQuery = useQuery({
    queryKey: ['payments', 'detail', detailId],
    queryFn: () => paymentsApi.get(detailId ?? ''),
    enabled: detailId !== null,
  })

  const confirmMutation = useApiMutation({
    mutationFn: paymentsApi.confirmMock,
    successMessage: 'Payment confirmed (mock)',
    invalidateKeys: [['payments'], ['orders'], ['notifications']],
  })

  const refundMutation = useApiMutation({
    mutationFn: ({ id, payload }: { id: string; payload: RefundPaymentPayload }) =>
      paymentsApi.refund(id, payload, createIdempotencyKey()),
    successMessage: 'Refund created',
    invalidateKeys: [['payments']],
    onSuccess: () => {
      setRefundPayment(null)
      refundForm.resetFields()
    },
  })

  const submitRefund = (values: RefundForm) => {
    if (!refundPayment) return
    const payload: RefundPaymentPayload = {
      amountMinor: values.amountMajor ? Math.round(values.amountMajor * 100) : undefined,
      reason: values.reason?.trim() || undefined,
    }
    refundMutation.mutate({ id: refundPayment.id, payload })
  }

  const canRefund = (payment: Payment) =>
    isStaff && (payment.status === 'succeeded' || payment.status === 'partially_refunded')

  const canMockConfirm = (payment: Payment) =>
    payment.provider === 'mock' && (payment.status === 'pending' || payment.status === 'waiting_for_capture')

  const columns: TableProps<Payment>['columns'] = [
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
          <Button size="small" onClick={() => setDetailId(record.id)}>
            View
          </Button>
          {canMockConfirm(record) && (
            <Button
              size="small"
              type="primary"
              loading={confirmMutation.isPending && confirmMutation.variables === record.id}
              onClick={() => confirmMutation.mutate(record.id)}
            >
              Confirm (mock)
            </Button>
          )}
          {canRefund(record) && (
            <Button
              size="small"
              danger
              onClick={() => {
                refundForm.resetFields()
                setRefundPayment(record)
              }}
            >
              Refund
            </Button>
          )}
        </Space>
      ),
    },
  ]

  const detail = detailQuery.data

  return (
    <>
      <PageHeader
        title="Payments"
        subtitle="YooKassa/Mock payments with idempotency, webhooks and refunds (/api/v1/payments)."
      />

      <FilterBar>
        <Select
          placeholder="Status"
          allowClear
          options={PAYMENT_STATUS_OPTIONS}
          value={statusFilter}
          onChange={(value) => {
            setStatusFilter(value)
            table.resetPage()
          }}
          style={{ width: 190 }}
        />
        <InputNumber
          placeholder="Order ID"
          min={1}
          value={orderIdFilter}
          onChange={(value) => {
            setOrderIdFilter(value ?? undefined)
            table.resetPage()
          }}
          style={{ width: 130 }}
        />
        <Button
          onClick={() => {
            setStatusFilter(undefined)
            setOrderIdFilter(undefined)
            table.resetPage()
          }}
        >
          Reset
        </Button>
      </FilterBar>

      <DataTable
        columns={columns}
        dataSource={listQuery.data?.data ?? []}
        loading={listQuery.isLoading || listQuery.isFetching}
        error={listQuery.error}
        onRetry={() => void listQuery.refetch()}
        pagination={{ ...table.pagination, total: listQuery.data?.meta.total ?? 0 }}
      />

      <Drawer
        title={detail ? `Payment ${detail.id}` : 'Payment'}
        open={detailId !== null}
        onClose={() => setDetailId(null)}
        size={560}
      >
        {detailQuery.isError ? (
          <Alert
            type="error"
            showIcon
            message="Failed to load payment"
            description={getErrorMessage(detailQuery.error)}
            action={
              <Button size="small" onClick={() => void detailQuery.refetch()}>
                Retry
              </Button>
            }
          />
        ) : detailQuery.isFetching && !detail ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '32px 0' }}>
            <Spin />
          </div>
        ) : detail ? (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <div className="kv">
              <span className="k">Order</span>
              <span>{detail.orderId}</span>
              <span className="k">User</span>
              <span>{detail.userId}</span>
              <span className="k">Provider</span>
              <span>{detail.provider}</span>
              <span className="k">Provider payment ID</span>
              <span>{detail.providerPaymentId ?? '-'}</span>
              <span className="k">Amount</span>
              <span>{formatMinorMoney(detail.amountMinor, detail.currency)}</span>
              <span className="k">Status</span>
              <span>
                <StatusTag value={detail.status} colors={STATUS_COLORS.payment} />
              </span>
              <span className="k">Description</span>
              <span>{detail.description ?? '-'}</span>
              <span className="k">Confirmation URL</span>
              <span>
                {detail.confirmationUrl ? (
                  <a href={detail.confirmationUrl} target="_blank" rel="noreferrer">
                    Open payment page
                  </a>
                ) : (
                  '-'
                )}
              </span>
              <span className="k">Paid at</span>
              <span>{formatDate(detail.paidAt)}</span>
              <span className="k">Created</span>
              <span>{formatDate(detail.createdAt)}</span>
            </div>
            <JsonPreview value={detail} />
          </Space>
        ) : null}
      </Drawer>

      <Modal
        title={refundPayment ? `Refund payment for order #${refundPayment.orderId}` : 'Refund payment'}
        open={refundPayment !== null}
        onCancel={() => {
          if (refundMutation.isPending) return
          setRefundPayment(null)
          refundForm.resetFields()
        }}
        closable={!refundMutation.isPending}
        mask={{ closable: !refundMutation.isPending }}
        keyboard={!refundMutation.isPending}
        footer={null}
        destroyOnHidden
      >
        {refundPayment && (
          <Typography.Paragraph type="secondary">
            Paid amount: {formatMinorMoney(refundPayment.amountMinor, refundPayment.currency)}. Leave the amount empty
            for a full remaining refund.
          </Typography.Paragraph>
        )}
        <Form<RefundForm> form={refundForm} layout="vertical" onFinish={submitRefund}>
          <Form.Item name="amountMajor" label="Refund amount (RUB)">
            <InputNumber min={0.01} step={0.01} precision={2} style={{ width: '100%' }} placeholder="Full refund" />
          </Form.Item>
          <Form.Item name="reason" label="Reason">
            <Input.TextArea rows={2} maxLength={500} placeholder="Customer request" />
          </Form.Item>
          <Button danger type="primary" htmlType="submit" block loading={refundMutation.isPending}>
            Create refund
          </Button>
        </Form>
      </Modal>
    </>
  )
}
