import { useState } from 'react'
import type { UploadProps } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { usePermissions } from '@/entities/session/model'
import { departmentsApi, employeesApi } from '@/shared/api/endpoints'
import type { EmployeeFormValues } from '@/features/employee-form'
import {
  useApiMutation,
  useCrudMutations,
  useDebouncedValue,
  useDetailDrawer,
  useEditorModal,
  useTableQuery,
  useTableState,
} from '@/shared/hooks'
import type { EmployeeStatus } from '@/shared/types'
import type { Employee, EmployeeListResponse } from '@/shared/types/api'
import { employeeColumns } from './columns'

export function useEmployeesPage() {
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

  const list = useTableQuery<EmployeeListResponse, Employee>({
    table,
    version: 'raw',
    filters: {
      search: debouncedSearch.trim() || undefined,
      status: statusFilter,
      departmentId: departmentFilter,
    },
    queryKey: (params) => ['employees', params],
    queryFn: (params) => employeesApi.list(params),
    enabled: canWrite,
  })

  const { saveMutation, remove, save } = useCrudMutations<EmployeeFormValues, Employee, Employee>({
    editor,
    detailDrawer,
    save: (values, editing) => (editing ? employeesApi.update(editing.id, values) : employeesApi.create(values)),
    createdMessage: 'Employee created',
    updatedMessage: 'Employee updated',
    remove: employeesApi.remove,
    removeSuccessMessage: 'Employee deleted',
    invalidateKeys: [['employees']],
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
    onRemove: remove,
    onDeleteImage: (id) => deleteImageMutation.mutate(id),
  })

  const openCreate = () => editor.openCreate({ status: 'active' })

  return {
    isAdmin,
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
  }
}
