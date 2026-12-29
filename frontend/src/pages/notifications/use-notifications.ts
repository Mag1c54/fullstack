import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { notificationsApi } from '@/shared/api/endpoints'
import { useApiMutation, useTableQuery, useTableState } from '@/shared/hooks'
import type { NotificationItem, NotificationListResponse } from '@/shared/types/api'
import { PREFERENCE_TYPES, notificationColumns, preferenceColumns } from './columns'

export type NotificationReadFilter = 'all' | 'unread'

export function useNotificationsPage() {
  const table = useTableState('createdAt', 10)
  const [readFilter, setReadFilter] = useState<NotificationReadFilter>('all')

  const list = useTableQuery<NotificationListResponse, NotificationItem>({
    table,
    includeSort: false,
    filters: { unreadOnly: readFilter === 'unread' ? true : undefined },
    queryKey: (params) => ['notifications', 'list', params],
    queryFn: (params) => notificationsApi.list(params),
  })

  const preferencesQuery = useQuery({
    queryKey: ['notifications', 'preferences'],
    queryFn: notificationsApi.preferences,
  })

  const markReadMutation = useApiMutation({
    mutationFn: notificationsApi.markRead,
    successMessage: 'Notification marked as read',
    invalidateKeys: [['notifications']],
  })

  const markAllMutation = useApiMutation({
    mutationFn: notificationsApi.markAllRead,
    successMessage: (data) => `Marked as read: ${data.updated}`,
    invalidateKeys: [['notifications']],
  })

  const removeMutation = useApiMutation({
    mutationFn: notificationsApi.remove,
    successMessage: 'Notification deleted',
    invalidateKeys: [['notifications']],
  })

  const preferencesMutation = useApiMutation({
    mutationFn: notificationsApi.updatePreferences,
    successMessage: 'Preferences updated',
    invalidateKeys: [['notifications', 'preferences']],
  })

  const togglePreference = (type: string, channel: string, enabled: boolean) => {
    preferencesMutation.mutate([{ type, channel, enabled }])
  }

  const isEnabled = (type: string, channel: string) =>
    preferencesQuery.data?.find((item) => item.type === type && item.channel === channel)?.enabled ?? true

  const preferencesReady = preferencesQuery.isSuccess && preferencesQuery.data !== undefined

  const columns = notificationColumns({
    markReadPendingId: markReadMutation.isPending ? markReadMutation.variables : undefined,
    onMarkRead: (id) => markReadMutation.mutate(id),
    onRemove: (id) => removeMutation.mutate(id),
  })

  const preferenceTableColumns = preferenceColumns({
    ready: preferencesReady,
    isEnabled,
    pendingPreference: preferencesMutation.isPending ? preferencesMutation.variables?.[0] : undefined,
    onToggle: togglePreference,
  })

  const changeReadFilter = (value: NotificationReadFilter) => {
    setReadFilter(value)
    table.resetPage()
  }

  return {
    table,
    list,
    columns,
    readFilter,
    changeReadFilter,
    preferencesQuery,
    preferencesReady,
    preferenceRows: PREFERENCE_TYPES.map((type) => ({ type })),
    preferenceColumns: preferenceTableColumns,
    markAllMutation,
  }
}
