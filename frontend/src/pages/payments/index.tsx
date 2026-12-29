import { Alert, Button, Drawer, Form, Input, InputNumber, Modal, Select, Space, Spin, Typography } from 'antd'
import { PAYMENT_STATUS_OPTIONS, STATUS_COLORS } from '@/shared/lib/dictionaries'
import { formatDate, formatMinorMoney, getErrorMessage } from '@/shared/lib/utils'
import { FilterBar, JsonPreview, PageHeader, StatusTag, VersionedDataTable } from '@/shared/ui'
import { usePaymentsPage } from './use-payments'

export function PaymentsPage() {
  const {
    table,
    list,
    columns,
    statusFilter,
    setStatusFilter,
    orderIdFilter,
    setOrderIdFilter,
    resetFilters,
    detailId,
    setDetailId,
    detailQuery,
    refundPayment,
    refundForm,
    refundMutation,
    submitRefund,
    closeRefund,
  } = usePaymentsPage()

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
        <Button onClick={resetFilters}>Reset</Button>
      </FilterBar>

      <VersionedDataTable query={list.query} table={table} columns={columns} />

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
        onCancel={closeRefund}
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
        <Form form={refundForm} layout="vertical" onFinish={submitRefund}>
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
