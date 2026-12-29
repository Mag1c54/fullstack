import { Button, DatePicker, Input, InputNumber, Select } from 'antd'
import type { Dayjs } from 'dayjs'
import { OrderFormModal } from '@/features/order-form'
import { ORDER_STATUS_OPTIONS } from '@/shared/lib/dictionaries'
import { FilterBar, PageHeader, SortControls, VersionedDataTable } from '@/shared/ui'
import { OrderDetailDrawer } from './order-detail-drawer'
import { useOrdersPage } from './use-orders'

const sortOptions = [
  { value: 'createdAt', label: 'Created' },
  { value: 'total', label: 'Total' },
  { value: 'status', label: 'Status' },
  { value: 'orderNumber', label: 'Order #' },
]

export function OrdersPage() {
  const {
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
  } = useOrdersPage()

  return (
    <>
      <PageHeader
        title="Orders"
        subtitle="Ownership rules, status transitions and transactional stock changes."
        extra={
          <Button type="primary" onClick={openCreate}>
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

      <VersionedDataTable query={list.query} table={table} columns={columns} scrollX={1100} />

      <OrderFormModal
        open={editor.open}
        form={editor.form}
        productOptions={productOptions}
        productsLoading={productsQuery.isLoading}
        productsError={productsQuery.error}
        onRetryProducts={() => void productsQuery.refetch()}
        loading={createMutation.isPending}
        onCancel={editor.close}
        onSubmit={(values) => createMutation.mutate(values)}
      />

      <OrderDetailDrawer
        detailDrawer={detailDrawer}
        paymentsQuery={paymentsQuery}
        createPaymentMutation={createPaymentMutation}
        confirmMockMutation={confirmMockMutation}
        refundPaymentMutation={refundPaymentMutation}
        isStaff={isStaff}
      />
    </>
  )
}
