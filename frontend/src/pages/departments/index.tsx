import { useState } from 'react'
import { Button, Input, Select } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { departmentsApi } from '@/shared/api/endpoints'
import { usePermissions } from '@/entities/session/model'
import { DepartmentFormModal, type DepartmentFormValues } from '@/features/department-form'
import { useApiMutation, useDebouncedValue, useDetailDrawer, useEditorModal, useTableState } from '@/shared/hooks'
import { ACTIVE_OPTIONS } from '@/shared/lib/dictionaries'
import { DataTable, FilterBar, JsonDrawer, PageHeader, SortControls } from '@/shared/ui'
import type { Department } from '@/shared/types/api'
import { departmentColumns } from './columns'

const sortOptions = [
  { value: 'createdAt', label: 'Created' },
  { value: 'name', label: 'Name' },
]

export function DepartmentsPage() {
  const { isAdmin, canWrite } = usePermissions()
  const table = useTableState()
  const editor = useEditorModal<DepartmentFormValues, Department>()
  const detailDrawer = useDetailDrawer(departmentsApi.get)

  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState<boolean>()
  const debouncedSearch = useDebouncedValue(search)

  const params = {
    page: table.page,
    limit: table.limit,
    search: debouncedSearch.trim() || undefined,
    isActive: activeFilter,
    sortBy: table.sortBy,
    order: table.order,
  }

  const listQuery = useQuery({
    queryKey: ['departments', params],
    queryFn: () => departmentsApi.list(params),
  })

  const saveMutation = useApiMutation({
    mutationFn: (values: DepartmentFormValues) =>
      editor.editing ? departmentsApi.update(editor.editing.id, values) : departmentsApi.create(values),
    successMessage: editor.editing ? 'Department updated' : 'Department created',
    invalidateKeys: [['departments']],
    onSuccess: (department) => {
      editor.closeAfterSave()
      if (detailDrawer.open && detailDrawer.detail?.id === department.id) void detailDrawer.refresh()
    },
  })

  const removeMutation = useApiMutation({
    mutationFn: departmentsApi.remove,
    successMessage: 'Department deactivated',
    invalidateKeys: [['departments']],
    onSuccess: (_department, id) => {
      if (detailDrawer.open && detailDrawer.detail?.id === id) detailDrawer.close()
    },
  })

  const resetFilters = () => {
    setSearch('')
    setActiveFilter(undefined)
    table.resetPage()
  }

  const columns = departmentColumns({
    canWrite,
    isAdmin,
    onView: (id) => void detailDrawer.openDetail(id),
    onEdit: (department) =>
      editor.openEdit(department, {
        name: department.name,
        description: department.description ?? undefined,
        isActive: department.isActive,
      }),
    onRemove: (id) => removeMutation.mutate(id),
  })

  return (
    <>
      <PageHeader
        title="Departments"
        subtitle="Raw entity endpoints (no data wrapper) with Redis-cached reads."
        extra={
          canWrite ? (
            <Button type="primary" onClick={() => editor.openCreate({ isActive: true })}>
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

      <DataTable
        columns={columns}
        dataSource={listQuery.data?.items ?? []}
        loading={listQuery.isLoading || listQuery.isFetching}
        error={listQuery.error}
        onRetry={() => void listQuery.refetch()}
        scrollX={900}
        pagination={{ ...table.pagination, total: listQuery.data?.meta.total ?? 0 }}
      />

      <DepartmentFormModal
        open={editor.open}
        editing={editor.editing}
        form={editor.form}
        loading={saveMutation.isPending}
        onCancel={editor.close}
        onSubmit={(values) => saveMutation.mutate(values)}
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
