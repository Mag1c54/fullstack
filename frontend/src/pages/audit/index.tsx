import { useState } from 'react'
import { Button, DatePicker, Input, InputNumber, Select } from 'antd'
import { useQuery } from '@tanstack/react-query'
import type { Dayjs } from 'dayjs'
import { auditApi } from '@/shared/api/endpoints'
import { usePermissions } from '@/entities/session/model'
import { useDebouncedValue, useDetailDrawer, useTableState } from '@/shared/hooks'
import { toDateRangeParams } from '@/shared/lib/utils'
import { AccessDenied, DataTable, FilterBar, JsonDrawer, PageHeader, SortControls } from '@/shared/ui'
import type { AuditLog } from '@/shared/types/api'
import { auditColumns } from './columns'

const actions = [
  'auth.registered',
  'auth.login',
  'user.created',
  'user.updated',
  'user.deactivated',
  'user.profile_updated',
  'product.created',
  'product.updated',
  'product.deactivated',
  'order.created',
  'order.status_changed',
  'order.cancelled',
  'seed.run',
]
const entityTypes = ['user', 'product', 'order', 'system']

const sortOptions = [
  { value: 'createdAt', label: 'Created' },
  { value: 'action', label: 'Action' },
  { value: 'entityType', label: 'Entity type' },
]

export function AuditPage() {
  const { isAdmin } = usePermissions()
  const table = useTableState()
  const detailDrawer = useDetailDrawer<AuditLog>()

  const [actionFilter, setActionFilter] = useState<string>()
  const [entityFilter, setEntityFilter] = useState<string>()
  const [actorFilter, setActorFilter] = useState<number>()
  const [search, setSearch] = useState('')
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null)
  const debouncedSearch = useDebouncedValue(search)

  const params = {
    page: table.page,
    limit: table.limit,
    action: actionFilter,
    entityType: entityFilter,
    actorId: actorFilter,
    search: debouncedSearch.trim() || undefined,
    ...toDateRangeParams(range),
    sortBy: table.sortBy,
    order: table.order,
  }

  const listQuery = useQuery({
    queryKey: ['audit', params],
    queryFn: () => auditApi.list(params),
    enabled: isAdmin,
  })

  const resetFilters = () => {
    setActionFilter(undefined)
    setEntityFilter(undefined)
    setActorFilter(undefined)
    setSearch('')
    setRange(null)
    table.resetPage()
  }

  const columns = auditColumns({ onView: detailDrawer.show })

  if (!isAdmin) {
    return (
      <>
        <PageHeader title="Audit Logs" subtitle="Admin-only endpoint." />
        <AccessDenied description="GET /api/v1/audit-logs is restricted to admins." />
      </>
    )
  }

  return (
    <>
      <PageHeader title="Audit Logs" subtitle="Persisted events with action/entity/actor/date filters." />

      <FilterBar>
        <Select
          placeholder="Action"
          allowClear
          showSearch
          options={actions.map((a) => ({ value: a, label: a }))}
          value={actionFilter}
          onChange={(v) => {
            setActionFilter(v)
            table.resetPage()
          }}
          style={{ width: 200 }}
        />
        <Select
          placeholder="Entity type"
          allowClear
          options={entityTypes.map((e) => ({ value: e, label: e }))}
          value={entityFilter}
          onChange={(v) => {
            setEntityFilter(v)
            table.resetPage()
          }}
          style={{ width: 160 }}
        />
        <InputNumber
          placeholder="Actor ID"
          min={1}
          value={actorFilter}
          onChange={(v) => {
            setActorFilter(v ?? undefined)
            table.resetPage()
          }}
          style={{ width: 120 }}
        />
        <Input.Search
          placeholder="Search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            table.resetPage()
          }}
          allowClear
          style={{ width: 200 }}
        />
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
        loading={listQuery.isLoading || listQuery.isFetching}
        error={listQuery.error}
        onRetry={() => void listQuery.refetch()}
        scrollX={1100}
        pagination={{ ...table.pagination, total: listQuery.data?.meta.total ?? 0 }}
      />

      <JsonDrawer
        open={detailDrawer.open}
        title={detailDrawer.detail ? `Audit log #${detailDrawer.detail.id}` : 'Audit log'}
        onClose={detailDrawer.close}
        data={detailDrawer.detail}
        loading={detailDrawer.loading}
        error={detailDrawer.error}
      />
    </>
  )
}
