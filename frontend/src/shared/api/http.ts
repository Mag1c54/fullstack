import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { API_URL } from '@/shared/config/env'
import { getSessionBridge } from '@/shared/api/session-bridge'
import type { AuthResponse } from '@/shared/types'

type RetriableConfig = InternalAxiosRequestConfig & { _retry?: boolean }

export const http = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
})

export const rawHttp = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
})

http.interceptors.request.use((config) => {
  const token = getSessionBridge()?.getAccessToken()
  if (token) {
    config.headers = config.headers ?? {}
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

let refreshPromise: Promise<string | null> | null = null

export async function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const bridge = getSessionBridge()
      const refreshToken = bridge?.getRefreshToken()
      if (!refreshToken) return null
      try {
        const { data } = await rawHttp.post<AuthResponse>('/v1/auth/refresh', { refreshToken })
        const current = getSessionBridge()
        // The session was switched or cleared while the refresh was in flight.
        // Never overwrite a newer session with stale tokens.
        if (!current || current.getRefreshToken() !== refreshToken) {
          return null
        }
        current.setSession({
          user: data.user,
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
        })
        return data.accessToken
      } catch {
        const current = getSessionBridge()
        // Only clear the session that actually initiated this refresh.
        if (current?.getRefreshToken() === refreshToken) {
          current.clearSession()
        }
        return null
      }
    })().finally(() => {
      refreshPromise = null
    })
  }
  return refreshPromise
}

http.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const original = error.config as RetriableConfig | undefined
    const status = error.response?.status
    const url = original?.url ?? ''
    const isAuthCall =
      url.includes('/v1/auth/login') || url.includes('/v1/auth/register') || url.includes('/v1/auth/refresh')

    if (status === 401 && original && !original._retry && !isAuthCall) {
      original._retry = true
      const newToken = await refreshAccessToken()
      if (newToken) {
        original.headers = original.headers ?? {}
        original.headers.Authorization = `Bearer ${newToken}`
        return http(original)
      }
    }
    return Promise.reject(error)
  },
)
