import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Dayjs } from 'dayjs'
import { usePermissions } from '@/entities/session/model'
import { ordersApi, paymentsApi, productsApi } from '@/shared/api/endpoints'
import type { OrderFormValues } from '@/features/order-form'
import {
  useApiMutation,
  useDebouncedValue,
  useDetailDrawer,
  useEditorModal,
  useTableQuery,
  useTableState,
} from '@/shared/hooks'
import { createIdempotencyKey, formatMoney, toDateRangeParams } from '@/shared/lib/utils'
import type { OrderListResponse, OrderStatus } from '@/shared/types/api'
import type { Order } from '@/shared/types/api'
import { orderColumns } from './columns'

export function useOrdersPage() {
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

  const list = useTableQuery<OrderListResponse, Order>({
    table,
    filters: {
      status: statusFilter,
      userId: userIdFilter,
      search: debouncedSearch.trim() || undefined,
      ...toDateRangeParams(range),
    },
    queryKey: (params) => ['orders', params],
    queryFn: (params) => ordersApi.list(params),
  })

  const productsQuery = useQuery({
    queryKey: ['products', 'options'],
    queryFn: () => productsApi.listV1({ page: 1, limit: 100, sortBy: 'name', order: 'asc' }),
  })

  const productOptions = (productsQuery.data?.data ?? []).map((product) => ({
    value: product.id,
    label: `${product.name} — ${formatMoney(product.price)} (stock: ${product.stock})${product.isActive ? '' : ' · inactive'}`,
    disabled: !product.isActive || product.stock <= 0,
  }))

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
    onSuccess: (order) => {
      if (detailDrawer.open && detailDrawer.detail?.id === order.id) void detailDrawer.refresh()
    },
  })

  const cancelMutation = useApiMutation({
    mutationFn: ordersApi.cancel,
    successMessage: 'Order cancelled',
    invalidateKeys: [['orders'], ['products']],
    onSuccess: (order) => {
      if (detailDrawer.open && detailDrawer.detail?.id === order.id) void detailDrawer.refresh()
    },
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
    onSuccess: () => {
      if (detailDrawer.open) void detailDrawer.refresh()
    },
  })

  const confirmMockMutation = useApiMutation({
    mutationFn: paymentsApi.confirmMock,
    successMessage: 'Payment confirmed',
    invalidateKeys: [['payments'], ['orders'], ['notifications']],
    onSuccess: () => {
      if (detailDrawer.open) void detailDrawer.refresh()
    },
  })

  const refundPaymentMutation = useApiMutation({
    mutationFn: (paymentId: string) => paymentsApi.refund(paymentId, {}, createIdempotencyKey()),
    successMessage: 'Refund created',
    invalidateKeys: [['payments']],
    onSuccess: () => {
      if (detailDrawer.open) void detailDrawer.refresh()
    },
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

  const openCreate = () => editor.openCreate({ items: [{ quantity: 1 }] })

  return {
    isStaff,
    table,
    editor,
    detailDrawer,
    list,
    columns,
    statusFilter,
    setStatusFilter,
    userIdFilter,
    setUserIdFilter,
    search,
    setSearch,
    range,
    setRange,
    resetFilters,
    productsQuery,
    productOptions,
    createMutation,
    paymentsQuery,
    createPaymentMutation,
    confirmMockMutation,
    refundPaymentMutation,
    openCreate,
  }
}

export type OrdersPageModel = ReturnType<typeof useOrdersPage>
