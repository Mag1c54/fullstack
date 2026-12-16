import { Drawer } from 'antd'
import { JsonPreview } from './JsonPreview'

type JsonDrawerProps = {
  open: boolean
  title: string
  onClose: () => void
  data: unknown
  width?: number
}

export function JsonDrawer({ open, title, onClose, data, width = 520 }: JsonDrawerProps) {
  return (
    <Drawer title={title} open={open} onClose={onClose} width={width}>
      <JsonPreview value={data} />
    </Drawer>
  )
}
