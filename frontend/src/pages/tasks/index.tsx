import { useState } from 'react'
import { Button, Input, Select } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { employeesApi, tasksApi } from '@/shared/api/endpoints'
import { usePermissions } from '@/entities/session/model'
import { TaskFormModal, type TaskFormValues } from '@/features/task-form'
import { useApiMutation, useDebouncedValue, useDetailDrawer, useEditorModal, useTableState } from '@/shared/hooks'
import { TASK_STATUS_OPTIONS } from '@/shared/lib/dictionaries'
import { DataTable, FilterBar, JsonDrawer, PageHeader, SortControls } from '@/shared/ui'
import type { TaskStatus } from '@/shared/types'
import type { Task } from '@/shared/types/api'
import { taskColumns } from './columns'

const sortOptions = [
  { value: 'createdAt', label: 'Created' },
  { value: 'title', label: 'Title' },
  { value: 'status', label: 'Status' },
]

export function TasksPage() {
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

  const params = {
    page: table.page,
    limit: table.limit,
    search: debouncedSearch.trim() || undefined,
    status: statusFilter,
    assignedEmployeeId: employeeFilter,
    sortBy: table.sortBy,
    order: table.order,
  }

  const listQuery = useQuery({
    queryKey: ['tasks', params],
    queryFn: () => tasksApi.list(params),
  })

  const saveMutation = useApiMutation({
    mutationFn: (values: TaskFormValues) =>
      editor.editing ? tasksApi.update(editor.editing.id, values) : tasksApi.create(values),
    successMessage: editor.editing ? 'Task updated' : 'Task created',
    invalidateKeys: [['tasks']],
    onSuccess: (task) => {
      editor.closeAfterSave()
      if (detailDrawer.open && detailDrawer.detail?.id === task.id) void detailDrawer.refresh()
    },
  })

  const removeMutation = useApiMutation({
    mutationFn: tasksApi.remove,
    successMessage: 'Task deleted',
    invalidateKeys: [['tasks']],
    onSuccess: (_data, id) => {
      if (detailDrawer.open && detailDrawer.detail?.id === id) detailDrawer.close()
    },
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
    onRemove: (id) => removeMutation.mutate(id),
  })

  return (
    <>
      <PageHeader
        title="Tasks"
        subtitle="CRUD; creation enqueues a BullMQ job and publishes a Redis event."
        extra={
          canWrite ? (
            <Button type="primary" onClick={() => editor.openCreate({ status: 'todo' })}>
              Create task
            </Button>
          ) : undefined
        }
      />

      <FilterBar>
        <Input.Search
          placeholder="Search title/description"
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
          options={TASK_STATUS_OPTIONS}
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v)
            table.resetPage()
          }}
          style={{ width: 150 }}
        />
        {canWrite && (
          <Select
            placeholder="Assignee"
            allowClear
            showSearch
            optionFilterProp="label"
            loading={employeesQuery.isLoading}
            options={employeeOptions}
            value={employeeFilter}
            onChange={(v) => {
              setEmployeeFilter(v)
              table.resetPage()
            }}
            style={{ width: 200 }}
          />
        )}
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
        scrollX={1100}
        pagination={{ ...table.pagination, total: listQuery.data?.meta.total ?? 0 }}
      />

      <TaskFormModal
        open={editor.open}
        editing={editor.editing}
        form={editor.form}
        employeeOptions={employeeOptions}
        loading={saveMutation.isPending}
        onCancel={editor.close}
        onSubmit={(values) => saveMutation.mutate(values)}
      />

      <JsonDrawer
        open={detailDrawer.open}
        title={detailDrawer.detail ? `Task #${detailDrawer.detail.id}` : 'Task'}
        onClose={detailDrawer.close}
        data={detailDrawer.detail}
        loading={detailDrawer.loading}
        error={detailDrawer.error}
        onRetry={() => void detailDrawer.refresh()}
        width={500}
      />
    </>
  )
}
