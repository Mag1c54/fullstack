import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { clearQueryCache } from '@/shared/api/query-cache'
import { registerSessionBridge } from '@/shared/api/session-bridge'
import { TOKEN_KEYS } from '@/shared/config/env'
import type { User } from '@/shared/types'

interface SessionState {
  user: User | null
  accessToken: string | null
  refreshToken: string | null
  setSession: (payload: { user: User; accessToken: string; refreshToken: string }) => void
  setUser: (user: User | null) => void
  clear: () => void
}

export const useSessionStore = create<SessionState>()(
  persist(
    (set, get) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      setSession: ({ user, accessToken, refreshToken }) => {
        const previousUserId = get().user?.id
        if (previousUserId !== undefined && previousUserId !== user.id) {
          clearQueryCache()
        }
        localStorage.setItem(TOKEN_KEYS.access, accessToken)
        localStorage.setItem(TOKEN_KEYS.refresh, refreshToken)
        set({ user, accessToken, refreshToken })
      },
      setUser: (user) => set({ user }),
      clear: () => {
        clearQueryCache()
        localStorage.removeItem(TOKEN_KEYS.access)
        localStorage.removeItem(TOKEN_KEYS.refresh)
        set({ user: null, accessToken: null, refreshToken: null })
      },
    }),
    {
      name: 'session-storage',
      partialize: (s) => ({
        user: s.user,
        accessToken: s.accessToken,
        refreshToken: s.refreshToken,
      }),
    },
  ),
)

export const getAccessToken = () => useSessionStore.getState().accessToken
export const getRefreshToken = () => useSessionStore.getState().refreshToken
export const clearSession = () => useSessionStore.getState().clear()
export const setSession = (p: { user: User; accessToken: string; refreshToken: string }) =>
  useSessionStore.getState().setSession(p)

registerSessionBridge({
  getAccessToken,
  getRefreshToken,
  setSession,
  clearSession,
})

export function usePermissions() {
  const role = useSessionStore((s) => s.user?.role)
  return {
    role,
    isAdmin: role === 'admin',
    canWrite: role === 'admin' || role === 'manager',
  }
}
