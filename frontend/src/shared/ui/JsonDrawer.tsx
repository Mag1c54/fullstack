import { Alert, Button, Drawer, Spin } from 'antd'
import { JsonPreview } from './JsonPreview'

type JsonDrawerProps = {
  open: boolean
  title: string
  onClose: () => void
  data: unknown
  width?: number
  loading?: boolean
  error?: string | null
  onRetry?: () => void
}

export function JsonDrawer({ open, title, onClose, data, width = 520, loading, error, onRetry }: JsonDrawerProps) {
  return (
    <Drawer title={title} open={open} onClose={onClose} size={width}>
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '32px 0' }}>
          <Spin />
        </div>
      ) : error ? (
        <Alert
          type="error"
          showIcon
          message="Failed to load details"
          description={error}
          action={
            onRetry ? (
              <Button size="small" onClick={onRetry}>
                Retry
              </Button>
            ) : undefined
          }
        />
      ) : (
        <JsonPreview value={data} />
      )}
    </Drawer>
  )
}
