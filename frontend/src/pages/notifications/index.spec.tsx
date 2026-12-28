import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { App as AntApp } from 'antd'
import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { notificationsApi } from '@/shared/api/endpoints'
import { NotificationsPage } from './index'

vi.mock('@/shared/api/endpoints', () => ({
  notificationsApi: {
    list: vi.fn(),
    preferences: vi.fn(),
    markRead: vi.fn(),
    markAllRead: vi.fn(),
    remove: vi.fn(),
    updatePreferences: vi.fn(),
  },
}))

const mockedList = vi.mocked(notificationsApi.list)
const mockedPreferences = vi.mocked(notificationsApi.preferences)

function renderNotificationsPage() {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AntApp>
        <NotificationsPage />
      </AntApp>
    </QueryClientProvider>,
  )
}

describe('NotificationsPage', () => {
  beforeEach(() => {
    mockedList.mockReset()
    mockedPreferences.mockReset()
    mockedList.mockResolvedValue({
      data: [],
      meta: { total: 0, page: 1, limit: 10, totalPages: 0, hasNextPage: false, hasPreviousPage: false },
    })
  })

  it('lists backend notification types and reflects saved preferences', async () => {
    mockedPreferences.mockResolvedValue([{ type: 'order.paid', channel: 'email', enabled: false }])

    renderNotificationsPage()

    expect(await screen.findByText('employee.updated')).toBeInTheDocument()
    expect(screen.getByText('employee.deleted')).toBeInTheDocument()
    expect(screen.getByText('task.updated')).toBeInTheDocument()
    expect(screen.getByText('task.deleted')).toBeInTheDocument()
    expect(screen.queryByText('task.assigned')).not.toBeInTheDocument()

    const orderPaidRow = screen.getByText('order.paid').closest('tr')
    expect(orderPaidRow).not.toBeNull()
    const switches = within(orderPaidRow as HTMLTableRowElement).getAllByRole('switch')
    expect(switches[1]).toHaveAttribute('aria-checked', 'false')
    expect(switches[0]).toHaveAttribute('aria-checked', 'true')
    expect(switches[0]).not.toBeDisabled()
  })

  it('shows an error instead of preferences when they fail to load', async () => {
    mockedPreferences.mockRejectedValue(new Error('Preferences down'))

    renderNotificationsPage()

    expect(await screen.findByText('Failed to load channel preferences')).toBeInTheDocument()
    expect(screen.getByText('Preferences down')).toBeInTheDocument()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  })
})
