import { Button, Input, Select } from 'antd'
import { TaskFormModal } from '@/features/task-form'
import { TASK_STATUS_OPTIONS } from '@/shared/lib/dictionaries'
import { FilterBar, JsonDrawer, PageHeader, SortControls, VersionedDataTable } from '@/shared/ui'
import { useTasksPage } from './use-tasks'

const sortOptions = [
  { value: 'createdAt', label: 'Created' },
  { value: 'title', label: 'Title' },
  { value: 'status', label: 'Status' },
]

export function TasksPage() {
  const {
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
  } = useTasksPage()

  return (
    <>
      <PageHeader
        title="Tasks"
        subtitle="CRUD; creation enqueues a BullMQ job and publishes a Redis event."
        extra={
          canWrite ? (
            <Button type="primary" onClick={openCreate}>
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

      <VersionedDataTable version="raw" query={list.query} table={table} columns={columns} scrollX={1100} />

      <TaskFormModal
        open={editor.open}
        editing={editor.editing}
        form={editor.form}
        employeeOptions={employeeOptions}
        loading={saveMutation.isPending}
        onCancel={editor.close}
        onSubmit={save}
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
