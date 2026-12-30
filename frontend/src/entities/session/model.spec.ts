import { QueryClient } from '@tanstack/react-query'
import { beforeEach, describe, expect, it } from 'vitest'
import { registerQueryClient } from '@/shared/api/query-cache'
import { SESSION_STORAGE_KEY } from '@/shared/config/env'
import type { User } from '@/shared/types'
import { clearSession, getAccessToken, getRefreshToken, setSession, useSessionStore } from './model'

const user: User = {
  id: 1,
  name: 'Admin User',
  email: 'admin@example.com',
  role: 'admin',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

describe('session model', () => {
  beforeEach(() => {
    clearSession()
    localStorage.clear()
  })

  it('persists session state in a single storage entry without mirroring token keys', () => {
    setSession({ user, accessToken: 'access-1', refreshToken: 'refresh-1' })

    expect(useSessionStore.getState().user).toEqual(user)
    expect(getAccessToken()).toBe('access-1')
    expect(getRefreshToken()).toBe('refresh-1')

    const persisted = JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY) ?? '{}')
    expect(persisted.state).toEqual({
      user,
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
    })
    expect(localStorage.getItem('accessToken')).toBeNull()
    expect(localStorage.getItem('refreshToken')).toBeNull()
  })

  it('updates only the user via setUser', () => {
    setSession({ user, accessToken: 'access-1', refreshToken: 'refresh-1' })

    useSessionStore.getState().setUser({ ...user, name: 'Renamed' })

    expect(useSessionStore.getState().user?.name).toBe('Renamed')
    expect(getAccessToken()).toBe('access-1')
    expect(getRefreshToken()).toBe('refresh-1')
  })

  it('clears state and persisted tokens on clearSession', () => {
    setSession({ user, accessToken: 'access-1', refreshToken: 'refresh-1' })

    clearSession()

    expect(useSessionStore.getState().user).toBeNull()
    expect(getAccessToken()).toBeNull()
    expect(getRefreshToken()).toBeNull()
    expect(localStorage.getItem('accessToken')).toBeNull()
    expect(localStorage.getItem('refreshToken')).toBeNull()
    const persisted = JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY) ?? '{}')
    expect(persisted.state).toEqual({
      user: null,
      accessToken: null,
      refreshToken: null,
    })
  })

  it('clears the query cache on logout and when switching users', () => {
    const queryClient = new QueryClient()
    registerQueryClient(queryClient)

    setSession({ user, accessToken: 'access-1', refreshToken: 'refresh-1' })
    queryClient.setQueryData(['users'], [{ id: 1 }])
    clearSession()
    expect(queryClient.getQueryData(['users'])).toBeUndefined()

    setSession({ user, accessToken: 'access-2', refreshToken: 'refresh-2' })
    queryClient.setQueryData(['users'], [{ id: 1 }])
    setSession({ user, accessToken: 'access-3', refreshToken: 'refresh-3' })
    expect(queryClient.getQueryData(['users'])).toEqual([{ id: 1 }])

    const otherUser = { ...user, id: 2, email: 'other@example.com' }
    setSession({ user: otherUser, accessToken: 'access-4', refreshToken: 'refresh-4' })
    expect(queryClient.getQueryData(['users'])).toBeUndefined()
  })
})
