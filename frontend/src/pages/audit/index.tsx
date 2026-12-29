import { Button, DatePicker, Input, InputNumber, Select } from 'antd'
import type { Dayjs } from 'dayjs'
import { AccessDenied, FilterBar, JsonDrawer, PageHeader, SortControls, VersionedDataTable } from '@/shared/ui'
import { useAuditPage } from './use-audit'

const sortOptions = [
  { value: 'createdAt', label: 'Created' },
  { value: 'action', label: 'Action' },
  { value: 'entityType', label: 'Entity type' },
]

export function AuditPage() {
  const {
    isAdmin,
    table,
    detailDrawer,
    list,
    columns,
    actionFilter,
    setActionFilter,
    entityFilter,
    setEntityFilter,
    actorFilter,
    setActorFilter,
    search,
    setSearch,
    range,
    setRange,
    resetFilters,
    actionOptions,
    entityOptions,
  } = useAuditPage()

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
          options={actionOptions}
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
          options={entityOptions}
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

      <VersionedDataTable query={list.query} table={table} columns={columns} scrollX={1100} />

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
