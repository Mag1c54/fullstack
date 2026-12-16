import { beforeEach, describe, expect, it } from 'vitest'
import { TOKEN_KEYS } from '@/shared/config/env'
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

  it('stores session state and mirrors tokens into localStorage', () => {
    setSession({ user, accessToken: 'access-1', refreshToken: 'refresh-1' })

    expect(useSessionStore.getState().user).toEqual(user)
    expect(getAccessToken()).toBe('access-1')
    expect(getRefreshToken()).toBe('refresh-1')
    expect(localStorage.getItem(TOKEN_KEYS.access)).toBe('access-1')
    expect(localStorage.getItem(TOKEN_KEYS.refresh)).toBe('refresh-1')

    const persisted = JSON.parse(localStorage.getItem('session-storage') ?? '{}')
    expect(persisted.state).toEqual({
      user,
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
    })
  })

  it('updates only the user via setUser', () => {
    setSession({ user, accessToken: 'access-1', refreshToken: 'refresh-1' })

    useSessionStore.getState().setUser({ ...user, name: 'Renamed' })

    expect(useSessionStore.getState().user?.name).toBe('Renamed')
    expect(getAccessToken()).toBe('access-1')
    expect(getRefreshToken()).toBe('refresh-1')
  })

  it('clears state and both token keys on clearSession', () => {
    setSession({ user, accessToken: 'access-1', refreshToken: 'refresh-1' })

    clearSession()

    expect(useSessionStore.getState().user).toBeNull()
    expect(getAccessToken()).toBeNull()
    expect(getRefreshToken()).toBeNull()
    expect(localStorage.getItem(TOKEN_KEYS.access)).toBeNull()
    expect(localStorage.getItem(TOKEN_KEYS.refresh)).toBeNull()
  })
})
