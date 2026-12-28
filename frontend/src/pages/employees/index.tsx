import { useState } from 'react'
import { Button, Input, Select } from 'antd'
import type { UploadProps } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { departmentsApi, employeesApi } from '@/shared/api/endpoints'
import { usePermissions } from '@/entities/session/model'
import { EmployeeFormModal, type EmployeeFormValues } from '@/features/employee-form'
import { useApiMutation, useDebouncedValue, useDetailDrawer, useEditorModal, useTableState } from '@/shared/hooks'
import { EMPLOYEE_STATUS_OPTIONS } from '@/shared/lib/dictionaries'
import { AccessDenied, DataTable, FilterBar, JsonDrawer, PageHeader, SortControls } from '@/shared/ui'
import type { EmployeeStatus } from '@/shared/types'
import type { Employee } from '@/shared/types/api'
import { employeeColumns } from './columns'

const sortOptions = [
  { value: 'createdAt', label: 'Created' },
  { value: 'name', label: 'Name' },
  { value: 'email', label: 'Email' },
  { value: 'salary', label: 'Salary' },
  { value: 'status', label: 'Status' },
]

export function EmployeesPage() {
  const { isAdmin, canWrite } = usePermissions()
  const table = useTableState()
  const editor = useEditorModal<EmployeeFormValues, Employee>()
  const detailDrawer = useDetailDrawer(employeesApi.get)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<EmployeeStatus>()
  const [departmentFilter, setDepartmentFilter] = useState<number>()
  const debouncedSearch = useDebouncedValue(search)

  const departmentsQuery = useQuery({
    queryKey: ['departments', 'options'],
    queryFn: () => departmentsApi.list({ page: 1, limit: 100 }),
    enabled: canWrite,
  })

  const params = {
    page: table.page,
    limit: table.limit,
    search: debouncedSearch.trim() || undefined,
    status: statusFilter,
    departmentId: departmentFilter,
    sortBy: table.sortBy,
    order: table.order,
  }

  const listQuery = useQuery({
    queryKey: ['employees', params],
    queryFn: () => employeesApi.list(params),
    enabled: canWrite,
  })

  const saveMutation = useApiMutation({
    mutationFn: (values: EmployeeFormValues) =>
      editor.editing ? employeesApi.update(editor.editing.id, values) : employeesApi.create(values),
    successMessage: editor.editing ? 'Employee updated' : 'Employee created',
    invalidateKeys: [['employees']],
    onSuccess: (employee) => {
      editor.closeAfterSave()
      if (detailDrawer.open && detailDrawer.detail?.id === employee.id) void detailDrawer.refresh()
    },
  })

  const removeMutation = useApiMutation({
    mutationFn: employeesApi.remove,
    successMessage: 'Employee deleted',
    invalidateKeys: [['employees']],
    onSuccess: (_data, id) => {
      if (detailDrawer.open && detailDrawer.detail?.id === id) detailDrawer.close()
    },
  })

  const imageMutation = useApiMutation({
    mutationFn: ({ id, file }: { id: number; file: File }) => employeesApi.uploadImage(id, file),
    successMessage: 'Image uploaded',
    invalidateKeys: [['employees']],
    onSuccess: (_data, variables) => {
      if (detailDrawer.open && detailDrawer.detail?.id === variables.id) void detailDrawer.refresh()
    },
  })

  const deleteImageMutation = useApiMutation({
    mutationFn: employeesApi.deleteImage,
    successMessage: 'Image removed',
    invalidateKeys: [['employees']],
    onSuccess: (_data, id) => {
      if (detailDrawer.open && detailDrawer.detail?.id === id) void detailDrawer.refresh()
    },
  })

  const uploadRequest =
    (id: number): UploadProps['customRequest'] =>
    (options) => {
      imageMutation.mutate(
        { id, file: options.file as File },
        {
          onSuccess: () => options.onSuccess?.({}),
          onError: (e) => options.onError?.(e),
        },
      )
    }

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

  const departmentOptions = (departmentsQuery.data?.items ?? []).map((d) => ({
    value: d.id,
    label: d.name,
  }))

  const resetFilters = () => {
    setSearch('')
    setStatusFilter(undefined)
    setDepartmentFilter(undefined)
    table.resetPage()
  }

  const columns = employeeColumns({
    canWrite,
    isAdmin,
    uploadRequest,
    onView: (id) => void detailDrawer.openDetail(id),
    onEdit: (employee) =>
      editor.openEdit(employee, {
        name: employee.name,
        email: employee.email,
        position: employee.position ?? undefined,
        salary: employee.salary === null ? undefined : Number(employee.salary),
        status: employee.status,
        departmentId: employee.departmentId ?? undefined,
      }),
    onRemove: (id) => removeMutation.mutate(id),
    onDeleteImage: (id) => deleteImageMutation.mutate(id),
  })

  return (
    <>
      <PageHeader
        title="Employees"
        subtitle="CRUD plus S3-compatible image upload (field name: image)."
        extra={
          canWrite ? (
            <Button type="primary" onClick={() => editor.openCreate({ status: 'active' })}>
              Create employee
            </Button>
          ) : undefined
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

      <DataTable
        columns={columns}
        dataSource={listQuery.data?.items ?? []}
        loading={listQuery.isLoading || listQuery.isFetching}
        error={listQuery.error}
        onRetry={() => void listQuery.refetch()}
        scrollX={1300}
        pagination={{ ...table.pagination, total: listQuery.data?.meta.total ?? 0 }}
      />

      <EmployeeFormModal
        open={editor.open}
        editing={editor.editing}
        form={editor.form}
        departmentOptions={departmentOptions}
        loading={saveMutation.isPending}
        onCancel={editor.close}
        onSubmit={(values) => saveMutation.mutate(values)}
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
