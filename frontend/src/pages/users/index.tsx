import { Button, Input, Select } from 'antd'
import { UserFormModal } from '@/features/user-form'
import { ACTIVE_OPTIONS, USER_ROLE_OPTIONS } from '@/shared/lib/dictionaries'
import { AccessDenied, FilterBar, JsonDrawer, PageHeader, SortControls, VersionedDataTable } from '@/shared/ui'
import { useUsersPage } from './use-users'

const sortOptions = [
  { value: 'createdAt', label: 'Created' },
  { value: 'name', label: 'Name' },
  { value: 'email', label: 'Email' },
  { value: 'role', label: 'Role' },
]

export function UsersPage() {
  const {
    isAdmin,
    table,
    editor,
    detailDrawer,
    list,
    columns,
    search,
    setSearch,
    roleFilter,
    setRoleFilter,
    activeFilter,
    setActiveFilter,
    resetFilters,
    saveMutation,
    save,
    openCreate,
  } = useUsersPage()

  if (!isAdmin) {
    return (
      <>
        <PageHeader title="Users" subtitle="Admin-only endpoints." />
        <AccessDenied description="GET/POST/PATCH/DELETE /api/v1/users are restricted to administrators." />
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="Users"
        subtitle="Admin CRUD with role/status filters and soft delete."
        extra={
          <Button type="primary" onClick={openCreate}>
            Create user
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
          placeholder="Role"
          allowClear
          options={USER_ROLE_OPTIONS}
          value={roleFilter}
          onChange={(v) => {
            setRoleFilter(v)
            table.resetPage()
          }}
          style={{ width: 140 }}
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

      <VersionedDataTable query={list.query} table={table} columns={columns} scrollX={1000} />

      <UserFormModal
        open={editor.open}
        editing={editor.editing}
        form={editor.form}
        loading={saveMutation.isPending}
        onCancel={editor.close}
        onSubmit={save}
      />

      <JsonDrawer
        open={detailDrawer.open}
        title={detailDrawer.detail ? `User #${detailDrawer.detail.id}` : 'User'}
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
