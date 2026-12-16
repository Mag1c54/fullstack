import { Alert } from 'antd'

type AccessDeniedProps = {
  message?: string
  description?: string
}

export function AccessDenied({ message = 'Admin role required', description }: AccessDeniedProps) {
  return <Alert type="warning" showIcon message={message} description={description} />
}
