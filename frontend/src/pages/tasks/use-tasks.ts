import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { usePermissions } from '@/entities/session/model'
import { employeesApi, tasksApi } from '@/shared/api/endpoints'
import type { TaskFormValues } from '@/features/task-form'
import {
  useCrudMutations,
  useDebouncedValue,
  useDetailDrawer,
  useEditorModal,
  useTableQuery,
  useTableState,
} from '@/shared/hooks'
import type { TaskStatus } from '@/shared/types'
import type { Task, TaskListResponse } from '@/shared/types/api'
import { taskColumns } from './columns'

export function useTasksPage() {
  const { isAdmin, canWrite } = usePermissions()
  const table = useTableState()
  const editor = useEditorModal<TaskFormValues, Task>()
  const detailDrawer = useDetailDrawer(tasksApi.get)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<TaskStatus>()
  const [employeeFilter, setEmployeeFilter] = useState<number>()
  const debouncedSearch = useDebouncedValue(search)

  const employeesQuery = useQuery({
    queryKey: ['employees', 'options'],
    queryFn: () => employeesApi.list({ page: 1, limit: 100 }),
    enabled: canWrite,
  })

  const list = useTableQuery<TaskListResponse, Task>({
    table,
    version: 'raw',
    filters: {
      search: debouncedSearch.trim() || undefined,
      status: statusFilter,
      assignedEmployeeId: employeeFilter,
    },
    queryKey: (params) => ['tasks', params],
    queryFn: (params) => tasksApi.list(params),
  })

  const { saveMutation, remove, save } = useCrudMutations<TaskFormValues, Task, Task>({
    editor,
    detailDrawer,
    save: (values, editing) => (editing ? tasksApi.update(editing.id, values) : tasksApi.create(values)),
    createdMessage: 'Task created',
    updatedMessage: 'Task updated',
    remove: tasksApi.remove,
    removeSuccessMessage: 'Task deleted',
    invalidateKeys: [['tasks']],
  })

  const employeeOptions = (employeesQuery.data?.items ?? []).map((e) => ({
    value: e.id,
    label: `${e.name} (#${e.id})`,
  }))

  const resetFilters = () => {
    setSearch('')
    setStatusFilter(undefined)
    setEmployeeFilter(undefined)
    table.resetPage()
  }

  const columns = taskColumns({
    canWrite,
    isAdmin,
    onView: (id) => void detailDrawer.openDetail(id),
    onEdit: (task) =>
      editor.openEdit(task, {
        title: task.title,
        description: task.description ?? undefined,
        status: task.status,
        assignedEmployeeId: task.assignedEmployeeId ?? undefined,
      }),
    onRemove: remove,
  })

  const openCreate = () => editor.openCreate({ status: 'todo' })

  return {
    canWrite,
    table,
    editor,
    detailDrawer,
    list,
    columns,
    employeesQuery,
    employeeOptions,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    employeeFilter,
    setEmployeeFilter,
    resetFilters,
    saveMutation,
    save,
    openCreate,
  }
}
