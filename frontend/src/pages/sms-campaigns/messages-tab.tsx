import { VersionedDataTable } from '@/shared/ui'
import { useMessagesTab } from './use-messages-tab'

export function MessagesTab() {
  const { table, list, columns } = useMessagesTab()

  return <VersionedDataTable query={list.query} table={table} columns={columns} scrollX={1300} />
}
