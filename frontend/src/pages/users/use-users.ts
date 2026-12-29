import { useState } from 'react'
import { usePermissions, useSessionStore } from '@/entities/session/model'
import { usersApi } from '@/shared/api/endpoints'
import type { UserFormValues } from '@/features/user-form'
import {
  useCrudMutations,
  useDebouncedValue,
  useDetailDrawer,
  useEditorModal,
  useTableQuery,
  useTableState,
} from '@/shared/hooks'
import type { User, UserListResponse, UserRole } from '@/shared/types/api'
import { userColumns } from './columns'

export function useUsersPage() {
  const currentUser = useSessionStore((s) => s.user)
  const { isAdmin } = usePermissions()
  const table = useTableState()
  const editor = useEditorModal<UserFormValues, User>()
  const detailDrawer = useDetailDrawer(usersApi.get)

  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<UserRole>()
  const [activeFilter, setActiveFilter] = useState<boolean>()
  const debouncedSearch = useDebouncedValue(search)

  const list = useTableQuery<UserListResponse, User>({
    table,
    filters: {
      search: debouncedSearch.trim() || undefined,
      role: roleFilter,
      isActive: activeFilter,
    },
    queryKey: (params) => ['users', params],
    queryFn: (params) => usersApi.list(params),
    enabled: isAdmin,
  })

  const { saveMutation, remove, save } = useCrudMutations<UserFormValues, User, User>({
    editor,
    detailDrawer,
    save: (values, editing) => {
      if (editing) {
        return usersApi.update(editing.id, {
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
    createdMessage: 'User created',
    updatedMessage: 'User updated',
    remove: usersApi.remove,
    removeSuccessMessage: 'User deactivated',
    invalidateKeys: [['users']],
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
    onRemove: remove,
  })

  const openCreate = () => editor.openCreate({ role: 'user', isActive: true })

  return {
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
  }
}
