import { Alert, Button } from 'antd'
import { getErrorMessage } from '@/shared/lib/utils'

interface ChatAlertsProps {
  connectionError: string | null
  historyIsError: boolean
  historyError: unknown
  onRetryHistory: () => void
}

export function ChatAlerts({ connectionError, historyIsError, historyError, onRetryHistory }: ChatAlertsProps) {
  return (
    <>
      {connectionError && (
        <Alert
          className="mb-16"
          type="warning"
          showIcon
          message="Chat connection problem"
          description={connectionError}
        />
      )}

      {historyIsError && (
        <Alert
          className="mb-16"
          type="error"
          showIcon
          message={getErrorMessage(historyError)}
          action={
            <Button size="small" onClick={onRetryHistory}>
              Retry
            </Button>
          }
        />
      )}
    </>
  )
}
