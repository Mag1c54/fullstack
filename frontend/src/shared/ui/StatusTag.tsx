import { Tag } from 'antd'

type StatusTagProps = {
  value: string
  colors?: Record<string, string>
}

export function StatusTag({ value, colors }: StatusTagProps) {
  return <Tag color={colors?.[value] ?? 'default'}>{value}</Tag>
}
