import { Tag } from 'antd'

type BooleanTagProps = {
  value: boolean
  trueLabel?: string
  falseLabel?: string
}

export function BooleanTag({ value, trueLabel = 'yes', falseLabel = 'no' }: BooleanTagProps) {
  return <Tag color={value ? 'green' : 'default'}>{value ? trueLabel : falseLabel}</Tag>
}
