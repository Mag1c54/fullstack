import { Button, Input, Select } from 'antd'
import { EmployeeFormModal } from '@/features/employee-form'
import { EMPLOYEE_STATUS_OPTIONS } from '@/shared/lib/dictionaries'
import { AccessDenied, FilterBar, JsonDrawer, PageHeader, SortControls, VersionedDataTable } from '@/shared/ui'
import { useEmployeesPage } from './use-employees'

const sortOptions = [
  { value: 'createdAt', label: 'Created' },
  { value: 'name', label: 'Name' },
  { value: 'email', label: 'Email' },
  { value: 'salary', label: 'Salary' },
  { value: 'status', label: 'Status' },
]

export function EmployeesPage() {
  const {
    canWrite,
    table,
    editor,
    detailDrawer,
    list,
    columns,
    departmentOptions,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    departmentFilter,
    setDepartmentFilter,
    resetFilters,
    saveMutation,
    save,
    openCreate,
  } = useEmployeesPage()

  if (!canWrite) {
    return (
      <>
        <PageHeader title="Employees" subtitle="Employee directory and salary management." />
        <AccessDenied
          message="Admin or manager role required"
          description="Employee endpoints are available to administrators and managers only."
        />
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="Employees"
        subtitle="CRUD plus S3-compatible image upload (field name: image)."
        extra={
          <Button type="primary" onClick={openCreate}>
            Create employee
          </Button>
        }
      />

      <FilterBar>
        <Input.Search
          placeholder="Search name/email"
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
          options={EMPLOYEE_STATUS_OPTIONS}
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v)
            table.resetPage()
          }}
          style={{ width: 150 }}
        />
        <Select
          placeholder="Department"
          allowClear
          options={departmentOptions}
          value={departmentFilter}
          onChange={(v) => {
            setDepartmentFilter(v)
            table.resetPage()
          }}
          style={{ width: 200 }}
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

      <VersionedDataTable version="raw" query={list.query} table={table} columns={columns} scrollX={1300} />

      <EmployeeFormModal
        open={editor.open}
        editing={editor.editing}
        form={editor.form}
        departmentOptions={departmentOptions}
        loading={saveMutation.isPending}
        onCancel={editor.close}
        onSubmit={save}
      />

      <JsonDrawer
        open={detailDrawer.open}
        title={detailDrawer.detail ? `Employee #${detailDrawer.detail.id}` : 'Employee'}
        onClose={detailDrawer.close}
        data={detailDrawer.detail}
        loading={detailDrawer.loading}
        error={detailDrawer.error}
        onRetry={() => void detailDrawer.refresh()}
        width={520}
      />
    </>
  )
}
