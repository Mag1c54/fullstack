import { Select } from 'antd'
import { SORT_ORDER_OPTIONS, type SelectOption } from '@/shared/lib/dictionaries'

type SortControlsProps = {
  sortBy: string
  order: 'asc' | 'desc'
  options: SelectOption<string>[]
  onSortByChange: (value: string) => void
  onOrderChange: (value: 'asc' | 'desc') => void
}

export function SortControls({ sortBy, order, options, onSortByChange, onOrderChange }: SortControlsProps) {
  return (
    <>
      <Select value={sortBy} onChange={onSortByChange} options={options} style={{ width: 150 }} />
      <Select
        value={order}
        onChange={(value) => onOrderChange(value)}
        options={SORT_ORDER_OPTIONS}
        style={{ width: 100 }}
      />
    </>
  )
}
