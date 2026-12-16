import { Card } from 'antd'
import type { PropsWithChildren } from 'react'

type AuthShellProps = PropsWithChildren<{
  title: string
  subtitle: string
}>

export function AuthShell({ title, subtitle, children }: AuthShellProps) {
  return (
    <div className="auth-shell">
      <Card className="auth-card">
        <div className="auth-brand">
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        {children}
      </Card>
    </div>
  )
}
