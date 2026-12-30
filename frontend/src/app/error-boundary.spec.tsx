import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { AppErrorBoundary, RouteErrorElement } from './error-boundary'

function BrokenComponent(): never {
  throw new Error('boom')
}

describe('error boundaries', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('AppErrorBoundary catches render errors and shows a recoverable fallback', () => {
    render(
      <AppErrorBoundary>
        <BrokenComponent />
      </AppErrorBoundary>,
    )

    expect(screen.getByText('Something went wrong')).toBeInTheDocument()
    expect(screen.getByText('boom')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to dashboard' })).toHaveAttribute('href', '/dashboard')
  })

  it('RouteErrorElement renders router render errors', async () => {
    const router = createMemoryRouter([
      {
        errorElement: <RouteErrorElement />,
        children: [{ path: '/', element: <BrokenComponent /> }],
      },
    ])

    render(<RouterProvider router={router} />)

    expect(await screen.findByText('Page failed to load')).toBeInTheDocument()
    expect(screen.getByText('boom')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument()
  })
})
