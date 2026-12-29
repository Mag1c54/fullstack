import { useState } from 'react'
import { usePermissions } from '@/entities/session/model'
import { departmentsApi } from '@/shared/api/endpoints'
import type { DepartmentFormValues } from '@/features/department-form'
import {
  useCrudMutations,
  useDebouncedValue,
  useDetailDrawer,
  useEditorModal,
  useTableQuery,
  useTableState,
} from '@/shared/hooks'
import type { Department, DepartmentListResponse } from '@/shared/types/api'
import { departmentColumns } from './columns'

export function useDepartmentsPage() {
  const { isAdmin, canWrite } = usePermissions()
  const table = useTableState()
  const editor = useEditorModal<DepartmentFormValues, Department>()
  const detailDrawer = useDetailDrawer(departmentsApi.get)

  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState<boolean>()
  const debouncedSearch = useDebouncedValue(search)

  const list = useTableQuery<DepartmentListResponse, Department>({
    table,
    version: 'raw',
    filters: {
      search: debouncedSearch.trim() || undefined,
      isActive: activeFilter,
    },
    queryKey: (params) => ['departments', params],
    queryFn: (params) => departmentsApi.list(params),
  })

  const { saveMutation, remove, save } = useCrudMutations<DepartmentFormValues, Department, Department>({
    editor,
    detailDrawer,
    save: (values, editing) => (editing ? departmentsApi.update(editing.id, values) : departmentsApi.create(values)),
    createdMessage: 'Department created',
    updatedMessage: 'Department updated',
    remove: departmentsApi.remove,
    removeSuccessMessage: 'Department deactivated',
    invalidateKeys: [['departments']],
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
    onRemove: remove,
  })

  const openCreate = () => editor.openCreate({ isActive: true })

  return {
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
  }
}
