import { Button, Input, Select } from 'antd'
import { DepartmentFormModal } from '@/features/department-form'
import { ACTIVE_OPTIONS } from '@/shared/lib/dictionaries'
import { FilterBar, JsonDrawer, PageHeader, SortControls, VersionedDataTable } from '@/shared/ui'
import { useDepartmentsPage } from './use-departments'

const sortOptions = [
  { value: 'createdAt', label: 'Created' },
  { value: 'name', label: 'Name' },
]

export function DepartmentsPage() {
  const {
    canWrite,
    table,
    editor,
    detailDrawer,
    list,
    columns,
    search,
    setSearch,
    activeFilter,
    setActiveFilter,
    resetFilters,
    saveMutation,
    save,
    openCreate,
  } = useDepartmentsPage()

  return (
    <>
      <PageHeader
        title="Departments"
        subtitle="Raw entity endpoints (no data wrapper) with Redis-cached reads."
        extra={
          canWrite ? (
            <Button type="primary" onClick={openCreate}>
              Create department
            </Button>
          ) : undefined
        }
      />

      <FilterBar>
        <Input.Search
          placeholder="Search name/description"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            table.resetPage()
          }}
          allowClear
          style={{ width: 260 }}
        />
        <Select
          placeholder="Active"
          allowClear
          options={ACTIVE_OPTIONS}
          value={activeFilter}
          onChange={(v) => {
            setActiveFilter(v)
            table.resetPage()
          }}
          style={{ width: 140 }}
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

      <VersionedDataTable version="raw" query={list.query} table={table} columns={columns} scrollX={900} />

      <DepartmentFormModal
        open={editor.open}
        editing={editor.editing}
        form={editor.form}
        loading={saveMutation.isPending}
        onCancel={editor.close}
        onSubmit={save}
      />

      <JsonDrawer
        open={detailDrawer.open}
        title={detailDrawer.detail ? `Department #${detailDrawer.detail.id}` : 'Department'}
        onClose={detailDrawer.close}
        data={detailDrawer.detail}
        loading={detailDrawer.loading}
        error={detailDrawer.error}
        onRetry={() => void detailDrawer.refresh()}
        width={480}
      />
    </>
  )
}
