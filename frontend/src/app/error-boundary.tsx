import { Button, Result } from 'antd'
import { Component } from 'react'
import type { ErrorInfo, PropsWithChildren } from 'react'
import { useRouteError } from 'react-router-dom'
import { getErrorMessage } from '@/shared/lib/utils'

type AppErrorBoundaryState = {
  error: Error | null
}

/**
 * Catches unexpected render errors outside the router (providers, layout shell)
 * and shows a recoverable fallback instead of a blank screen.
 */
export class AppErrorBoundary extends Component<PropsWithChildren, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled UI error:', error, info.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div className="auth-shell">
        <Result
          status="error"
          title="Something went wrong"
          subTitle={getErrorMessage(error)}
          extra={[
            <Button key="reload" type="primary" onClick={() => window.location.reload()}>
              Reload page
            </Button>,
            <Button key="dashboard" href="/dashboard">
              Go to dashboard
            </Button>,
          ]}
        />
      </div>
    )
  }
}

/**
 * Router-level errorElement: catches render errors and failed lazy route chunks,
 * including stale chunks after a new deployment.
 */
export function RouteErrorElement() {
  const error = useRouteError()

  return (
    <div className="auth-shell">
      <Result
        status="error"
        title="Page failed to load"
        subTitle={getErrorMessage(error)}
        extra={[
          <Button key="reload" type="primary" onClick={() => window.location.reload()}>
            Reload page
          </Button>,
          <Button key="dashboard" href="/dashboard">
            Go to dashboard
          </Button>,
        ]}
      />
    </div>
  )
}
