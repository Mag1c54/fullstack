import { useState } from 'react'
import type { Dayjs } from 'dayjs'
import { usePermissions } from '@/entities/session/model'
import { auditApi } from '@/shared/api/endpoints'
import { useDebouncedValue, useDetailDrawer, useTableQuery, useTableState } from '@/shared/hooks'
import { toDateRangeParams } from '@/shared/lib/utils'
import type { AuditListResponse, AuditLog } from '@/shared/types/api'
import { auditColumns } from './columns'

const ACTIONS = [
  'auth.registered',
  'auth.login',
  'user.created',
  'user.updated',
  'user.deactivated',
  'user.profile_updated',
  'product.created',
  'product.updated',
  'product.deactivated',
  'order.created',
  'order.status_changed',
  'order.cancelled',
  'seed.run',
]
const ENTITY_TYPES = ['user', 'product', 'order', 'system']

export function useAuditPage() {
  const { isAdmin } = usePermissions()
  const table = useTableState()
  const detailDrawer = useDetailDrawer<AuditLog>()

  const [actionFilter, setActionFilter] = useState<string>()
  const [entityFilter, setEntityFilter] = useState<string>()
  const [actorFilter, setActorFilter] = useState<number>()
  const [search, setSearch] = useState('')
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null)
  const debouncedSearch = useDebouncedValue(search)

  const list = useTableQuery<AuditListResponse, AuditLog>({
    table,
    filters: {
      action: actionFilter,
      entityType: entityFilter,
      actorId: actorFilter,
      search: debouncedSearch.trim() || undefined,
      ...toDateRangeParams(range),
    },
    queryKey: (params) => ['audit', params],
    queryFn: (params) => auditApi.list(params),
    enabled: isAdmin,
  })

  const resetFilters = () => {
    setActionFilter(undefined)
    setEntityFilter(undefined)
    setActorFilter(undefined)
    setSearch('')
    setRange(null)
    table.resetPage()
  }

  const columns = auditColumns({ onView: detailDrawer.show })

  return {
    isAdmin,
    table,
    detailDrawer,
    list,
    columns,
    actionFilter,
    setActionFilter,
    entityFilter,
    setEntityFilter,
    actorFilter,
    setActorFilter,
    search,
    setSearch,
    range,
    setRange,
    resetFilters,
    actionOptions: ACTIONS.map((action) => ({ value: action, label: action })),
    entityOptions: ENTITY_TYPES.map((entity) => ({ value: entity, label: entity })),
  }
}
