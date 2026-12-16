import type { User } from '@/shared/types'

export type SessionPayload = {
  user: User
  accessToken: string
  refreshToken: string
}

export type SessionBridge = {
  getAccessToken: () => string | null
  getRefreshToken: () => string | null
  setSession: (payload: SessionPayload) => void
  clearSession: () => void
}

let bridge: SessionBridge | null = null

export function registerSessionBridge(next: SessionBridge) {
  bridge = next
}

export function getSessionBridge(): SessionBridge | null {
  return bridge
}
