import { AxiosError, AxiosHeaders } from 'axios'
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, setSession, useSessionStore } from '@/entities/session/model'
import type { AuthResponse, User } from '@/shared/types'
import { http, rawHttp } from './http'

const user: User = {
  id: 1,
  name: 'Test User',
  email: 'user@example.com',
  role: 'user',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const refreshedAuth: AuthResponse = {
  accessToken: 'new-access',
  refreshToken: 'new-refresh',
  tokenType: 'bearer',
  expiresIn: 3600,
  refreshExpiresIn: 604800,
  user: { ...user, name: 'Refreshed User' },
}

function ok(config: InternalAxiosRequestConfig, data: unknown): AxiosResponse {
  return {
    data,
    status: 200,
    statusText: 'OK',
    headers: new AxiosHeaders(),
    config,
  }
}

function fail(config: InternalAxiosRequestConfig, status = 401, data: unknown = { message: 'Unauthorized' }) {
  return new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, undefined, {
    data,
    status,
    statusText: 'Error',
    headers: new AxiosHeaders(),
    config,
  })
}

function header(config: InternalAxiosRequestConfig | undefined, name: string): unknown {
  if (!config) return undefined
  const headers = config.headers as unknown as {
    get?: (key: string) => unknown
    [key: string]: unknown
  }
  return typeof headers.get === 'function' ? headers.get(name) : headers[name]
}

describe('http client', () => {
  beforeEach(() => {
    clearSession()
  })

  it('adds the Bearer token to authenticated requests', async () => {
    setSession({ user, accessToken: 'access-1', refreshToken: 'refresh-1' })

    let captured: InternalAxiosRequestConfig | undefined
    http.defaults.adapter = async (config) => {
      captured = config
      return ok(config, { data: [] })
    }

    await http.get('/v1/users')

    expect(header(captured, 'Authorization')).toBe('Bearer access-1')
  })

  it('does not add Authorization for anonymous requests', async () => {
    let captured: InternalAxiosRequestConfig | undefined
    http.defaults.adapter = async (config) => {
      captured = config
      return ok(config, {})
    }

    await http.get('/v1/products')

    expect(header(captured, 'Authorization')).toBeUndefined()
  })

  it('refreshes the token on 401 and retries the original request', async () => {
    setSession({ user, accessToken: 'old-access', refreshToken: 'old-refresh' })

    const httpCalls: InternalAxiosRequestConfig[] = []
    const rawCalls: InternalAxiosRequestConfig[] = []

    http.defaults.adapter = async (config) => {
      httpCalls.push(config)
      if (header(config, 'Authorization') === 'Bearer new-access') {
        return ok(config, { data: [{ id: 1 }] })
      }
      throw fail(config, 401)
    }

    rawHttp.defaults.adapter = async (config) => {
      rawCalls.push(config)
      return ok(config, refreshedAuth)
    }

    const response = await http.get('/v1/users')

    expect(response.data).toEqual({ data: [{ id: 1 }] })
    expect(httpCalls).toHaveLength(2)
    expect(header(httpCalls[1], 'Authorization')).toBe('Bearer new-access')
    expect(rawCalls).toHaveLength(1)
    expect(rawCalls[0]?.url).toBe('/v1/auth/refresh')
    expect(JSON.parse(String(rawCalls[0]?.data))).toEqual({ refreshToken: 'old-refresh' })
    expect(useSessionStore.getState()).toMatchObject({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
      user: refreshedAuth.user,
    })
  })

  it('shares a single refresh request between concurrent 401 responses', async () => {
    setSession({ user, accessToken: 'old-access', refreshToken: 'old-refresh' })

    let rawCalls = 0
    http.defaults.adapter = async (config) => {
      if (header(config, 'Authorization') === 'Bearer new-access') {
        return ok(config, { ok: true })
      }
      throw fail(config, 401)
    }

    rawHttp.defaults.adapter = async (config) => {
      rawCalls += 1
      await new Promise((resolve) => setTimeout(resolve, 10))
      return ok(config, refreshedAuth)
    }

    const [first, second] = await Promise.all([http.get('/v1/users'), http.get('/v1/orders')])

    expect(first.data).toEqual({ ok: true })
    expect(second.data).toEqual({ ok: true })
    expect(rawCalls).toBe(1)
  })

  it('clears the session when the refresh request fails', async () => {
    setSession({ user, accessToken: 'old-access', refreshToken: 'old-refresh' })

    http.defaults.adapter = async (config) => {
      throw fail(config, 401)
    }
    rawHttp.defaults.adapter = async (config) => {
      throw fail(config, 401, { message: 'Invalid refresh token' })
    }

    await expect(http.get('/v1/users')).rejects.toMatchObject({
      response: { status: 401 },
    })

    expect(useSessionStore.getState()).toMatchObject({
      user: null,
      accessToken: null,
      refreshToken: null,
    })
    expect(localStorage.getItem('accessToken')).toBeNull()
    expect(localStorage.getItem('refreshToken')).toBeNull()
  })

  it('does not retry a request more than once', async () => {
    setSession({ user, accessToken: 'old-access', refreshToken: 'old-refresh' })

    const refreshSpy = vi.fn()
    http.defaults.adapter = async (config) => {
      throw fail(config, 401)
    }
    rawHttp.defaults.adapter = async (config) => {
      refreshSpy()
      return ok(config, refreshedAuth)
    }

    await expect(http.get('/v1/users')).rejects.toMatchObject({
      response: { status: 401 },
    })

    expect(refreshSpy).toHaveBeenCalledTimes(1)
  })

  it('does not try to refresh for auth endpoints', async () => {
    setSession({ user, accessToken: 'old-access', refreshToken: 'old-refresh' })

    const refreshSpy = vi.fn()
    http.defaults.adapter = async (config) => {
      throw fail(config, 401)
    }
    rawHttp.defaults.adapter = async (config) => {
      refreshSpy()
      return ok(config, refreshedAuth)
    }

    await expect(http.post('/v1/auth/login', { email: 'a', password: 'b' })).rejects.toBeInstanceOf(AxiosError)
    expect(refreshSpy).not.toHaveBeenCalled()
  })

  it('skips refresh when there is no refresh token', async () => {
    setSession({ user, accessToken: 'old-access', refreshToken: 'old-refresh' })
    useSessionStore.setState({ refreshToken: null })

    const refreshSpy = vi.fn()
    http.defaults.adapter = async (config) => {
      throw fail(config, 401)
    }
    rawHttp.defaults.adapter = async (config) => {
      refreshSpy()
      return ok(config, refreshedAuth)
    }

    await expect(http.get('/v1/users')).rejects.toMatchObject({
      response: { status: 401 },
    })
    expect(refreshSpy).not.toHaveBeenCalled()
  })

  it('does not overwrite a newer session when a stale refresh succeeds late', async () => {
    setSession({ user, accessToken: 'old-access', refreshToken: 'old-refresh' })

    let resolveRefresh!: (value: AxiosResponse) => void
    const refreshDeferred = new Promise<AxiosResponse>((resolve) => {
      resolveRefresh = resolve
    })
    let refreshStarted!: () => void
    const refreshStartedPromise = new Promise<void>((resolve) => {
      refreshStarted = resolve
    })
    rawHttp.defaults.adapter = () => {
      refreshStarted()
      return refreshDeferred
    }
    http.defaults.adapter = async (config) => {
      throw fail(config, 401)
    }

    const pending = http.get('/v1/users').catch((error: unknown) => error)
    await refreshStartedPromise

    const newUser = { ...user, id: 2, email: 'other@example.com' }
    setSession({ user: newUser, accessToken: 'new-access', refreshToken: 'new-refresh' })

    resolveRefresh(ok({} as InternalAxiosRequestConfig, refreshedAuth))

    await expect(pending).resolves.toMatchObject({ response: { status: 401 } })
    expect(useSessionStore.getState()).toMatchObject({
      user: newUser,
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
    })
  })

  it('does not clear a newer session when a stale refresh fails late', async () => {
    setSession({ user, accessToken: 'old-access', refreshToken: 'old-refresh' })

    let rejectRefresh!: (reason?: unknown) => void
    const refreshDeferred = new Promise<AxiosResponse>((_resolve, reject) => {
      rejectRefresh = reject
    })
    let refreshStarted!: () => void
    const refreshStartedPromise = new Promise<void>((resolve) => {
      refreshStarted = resolve
    })
    rawHttp.defaults.adapter = () => {
      refreshStarted()
      return refreshDeferred
    }
    http.defaults.adapter = async (config) => {
      throw fail(config, 401)
    }

    const pending = http.get('/v1/users').catch((error: unknown) => error)
    await refreshStartedPromise
    await new Promise((resolve) => setTimeout(resolve, 0))

    const newUser = { ...user, id: 2, email: 'other@example.com' }
    setSession({ user: newUser, accessToken: 'new-access', refreshToken: 'new-refresh' })

    rejectRefresh(fail({} as InternalAxiosRequestConfig, 401))

    await expect(pending).resolves.toMatchObject({ response: { status: 401 } })
    expect(useSessionStore.getState()).toMatchObject({
      user: newUser,
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
    })
  })
})
