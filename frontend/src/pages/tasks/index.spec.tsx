import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { App as AntApp } from 'antd'
import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, setSession } from '@/entities/session/model'
import { employeesApi, tasksApi } from '@/shared/api/endpoints'
import { TasksPage } from './index'

vi.mock('@/shared/api/endpoints', () => ({
  tasksApi: {
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
  employeesApi: {
    list: vi.fn(),
  },
}))

const mockedTasksList = vi.mocked(tasksApi.list)
const mockedEmployeesList = vi.mocked(employeesApi.list)

function renderTasksPage() {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AntApp>
        <TasksPage />
      </AntApp>
    </QueryClientProvider>,
  )
}

describe('TasksPage', () => {
  beforeEach(() => {
    clearSession()
    mockedTasksList.mockReset()
    mockedEmployeesList.mockReset()
    mockedTasksList.mockResolvedValue({
      items: [],
      meta: { total: 0, page: 1, limit: 10, totalPages: 0, hasNextPage: false, hasPreviousPage: false },
    })
    mockedEmployeesList.mockResolvedValue({
      items: [],
      meta: { total: 0, page: 1, limit: 100, totalPages: 0, hasNextPage: false, hasPreviousPage: false },
    })
  })

  it('does not request employees or show the assignee filter for regular users', async () => {
    setSession({
      user: {
        id: 3,
        name: 'Regular User',
        email: 'user@example.com',
        role: 'user',
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      accessToken: 'access',
      refreshToken: 'refresh',
    })

    renderTasksPage()

    await waitFor(() => expect(mockedTasksList).toHaveBeenCalled())
    expect(mockedEmployeesList).not.toHaveBeenCalled()
    const assigneeSelect = screen.queryAllByText('Assignee').some((element) => element.closest('.ant-select'))
    expect(assigneeSelect).toBe(false)
    expect(screen.queryByRole('button', { name: 'Create task' })).not.toBeInTheDocument()
  })
})
