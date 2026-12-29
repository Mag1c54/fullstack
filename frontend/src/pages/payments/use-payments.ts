import { useState } from 'react'
import { Form } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { usePermissions } from '@/entities/session/model'
import { paymentsApi } from '@/shared/api/endpoints'
import { useApiMutation, useTableQuery, useTableState } from '@/shared/hooks'
import { createIdempotencyKey } from '@/shared/lib/utils'
import type { Payment, PaymentListResponse, PaymentStatus, RefundPaymentPayload } from '@/shared/types/api'
import { paymentColumns } from './columns'

type RefundForm = { amountMajor?: number; reason?: string }

export function usePaymentsPage() {
  const { canWrite: isStaff } = usePermissions()
  const table = useTableState('createdAt', 10)
  const [statusFilter, setStatusFilter] = useState<PaymentStatus>()
  const [orderIdFilter, setOrderIdFilter] = useState<number>()
  const [detailId, setDetailId] = useState<string | null>(null)
  const [refundPayment, setRefundPayment] = useState<Payment | null>(null)
  const [refundForm] = Form.useForm<RefundForm>()

  const list = useTableQuery<PaymentListResponse, Payment>({
    table,
    includeSort: false,
    filters: {
      status: statusFilter,
      orderId: orderIdFilter,
    },
    queryKey: (params) => ['payments', 'list', params],
    queryFn: (params) => paymentsApi.list(params),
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

  const openRefund = (payment: Payment) => {
    refundForm.resetFields()
    setRefundPayment(payment)
  }

  const closeRefund = () => {
    if (refundMutation.isPending) return
    setRefundPayment(null)
    refundForm.resetFields()
  }

  const resetFilters = () => {
    setStatusFilter(undefined)
    setOrderIdFilter(undefined)
    table.resetPage()
  }

  const columns = paymentColumns({
    isStaff,
    isConfirming: (id) => confirmMutation.isPending && confirmMutation.variables === id,
    onView: (id) => setDetailId(id),
    onConfirm: (id) => confirmMutation.mutate(id),
    onRefund: openRefund,
  })

  return {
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
  }
}
