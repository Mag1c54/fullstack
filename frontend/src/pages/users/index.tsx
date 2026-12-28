import { useState } from 'react'
import { Button, Input, Select } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { usersApi } from '@/shared/api/endpoints'
import { usePermissions, useSessionStore } from '@/entities/session/model'
import { UserFormModal, type UserFormValues } from '@/features/user-form'
import { useApiMutation, useDebouncedValue, useDetailDrawer, useEditorModal, useTableState } from '@/shared/hooks'
import { ACTIVE_OPTIONS, USER_ROLE_OPTIONS } from '@/shared/lib/dictionaries'
import { AccessDenied, DataTable, FilterBar, JsonDrawer, PageHeader, SortControls } from '@/shared/ui'
import type { User, UserRole } from '@/shared/types/api'
import { userColumns } from './columns'

const sortOptions = [
  { value: 'createdAt', label: 'Created' },
  { value: 'name', label: 'Name' },
  { value: 'email', label: 'Email' },
  { value: 'role', label: 'Role' },
]

export function UsersPage() {
  const currentUser = useSessionStore((s) => s.user)
  const { isAdmin } = usePermissions()
  const table = useTableState()
  const editor = useEditorModal<UserFormValues, User>()
  const detailDrawer = useDetailDrawer(usersApi.get)

  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<UserRole>()
  const [activeFilter, setActiveFilter] = useState<boolean>()
  const debouncedSearch = useDebouncedValue(search)

  const params = {
    page: table.page,
    limit: table.limit,
    search: debouncedSearch.trim() || undefined,
    role: roleFilter,
    isActive: activeFilter,
    sortBy: table.sortBy,
    order: table.order,
  }

  const listQuery = useQuery({
    queryKey: ['users', params],
    queryFn: () => usersApi.list(params),
    enabled: isAdmin,
  })

  const saveMutation = useApiMutation({
    mutationFn: async (values: UserFormValues) => {
      if (editor.editing) {
        return usersApi.update(editor.editing.id, {
          name: values.name,
          email: values.email,
          role: values.role,
          isActive: values.isActive,
          ...(values.password ? { password: values.password } : {}),
        })
      }
      if (!values.password) throw new Error('Password is required')
      return usersApi.create({
        name: values.name,
        email: values.email,
        password: values.password,
        role: values.role,
      })
    },
    successMessage: editor.editing ? 'User updated' : 'User created',
    invalidateKeys: [['users']],
    onSuccess: (user) => {
      editor.closeAfterSave()
      if (detailDrawer.open && detailDrawer.detail?.id === user.id) void detailDrawer.refresh()
    },
  })

  const removeMutation = useApiMutation({
    mutationFn: usersApi.remove,
    successMessage: 'User deactivated',
    invalidateKeys: [['users']],
    onSuccess: (_user, id) => {
      if (detailDrawer.open && detailDrawer.detail?.id === id) detailDrawer.close()
    },
  })

  const resetFilters = () => {
    setSearch('')
    setRoleFilter(undefined)
    setActiveFilter(undefined)
    table.resetPage()
  }

  const columns = userColumns({
    currentUserId: currentUser?.id,
    onView: (id) => void detailDrawer.openDetail(id),
    onEdit: (user) =>
      editor.openEdit(user, {
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
        password: undefined,
      }),
    onRemove: (id) => removeMutation.mutate(id),
  })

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
          <Button type="primary" onClick={() => editor.openCreate({ role: 'user', isActive: true })}>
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

      <DataTable
        columns={columns}
        dataSource={listQuery.data?.data ?? []}
        loading={listQuery.isLoading || listQuery.isFetching}
        error={listQuery.error}
        onRetry={() => void listQuery.refetch()}
        scrollX={1000}
        pagination={{ ...table.pagination, total: listQuery.data?.meta.total ?? 0 }}
      />

      <UserFormModal
        open={editor.open}
        editing={editor.editing}
        form={editor.form}
        loading={saveMutation.isPending}
        onCancel={editor.close}
        onSubmit={(values) => saveMutation.mutate(values)}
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
