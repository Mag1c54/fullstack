import { Alert } from 'antd'
import { getErrorMessage } from '@/shared/lib/utils'

type JsonPreviewProps = {
  value?: unknown
  error?: unknown
}

export function JsonPreview({ value, error }: JsonPreviewProps) {
  if (error) {
    return <Alert type="error" showIcon message={getErrorMessage(error)} />
  }
  return <pre className="pre-json">{JSON.stringify(value ?? null, null, 2)}</pre>
}
