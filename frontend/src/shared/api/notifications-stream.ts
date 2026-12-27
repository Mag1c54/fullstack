import { API_URL } from '@/shared/config/env'
import { refreshAccessToken } from '@/shared/api/http'
import { getSessionBridge } from '@/shared/api/session-bridge'
import type { NotificationReadPayload, NotificationStreamPayload } from '@/shared/types/api'

export type NotificationStreamEvent =
  { event: 'notification'; data: NotificationStreamPayload } | { event: 'read'; data: NotificationReadPayload }

export type SseMessage = {
  event: string
  data: string
}

export function resolveNotificationStreamUrl(): string {
  return `${API_URL.replace(/\/+$/, '')}/v1/notifications/stream`
}

/**
 * Incremental Server-Sent Events parser. Handles CRLF/LF frame delimiters,
 * multi-line `data:` fields and chunks split in the middle of a frame.
 */
export function createSseParser(onMessage: (message: SseMessage) => void) {
  let buffer = ''

  return {
    push(chunk: string) {
      buffer += chunk
      let match = /\r?\n\r?\n/.exec(buffer)
      while (match) {
        const block = buffer.slice(0, match.index)
        buffer = buffer.slice(match.index + match[0].length)
        const lines = block.split(/\r?\n/)
        let event = 'message'
        const dataLines: string[] = []
        for (const line of lines) {
          if (!line || line.startsWith(':')) continue
          const colon = line.indexOf(':')
          const field = colon === -1 ? line : line.slice(0, colon)
          let value = colon === -1 ? '' : line.slice(colon + 1)
          if (value.startsWith(' ')) value = value.slice(1)
          if (field === 'event') event = value
          else if (field === 'data') dataLines.push(value)
        }
        if (dataLines.length > 0) {
          onMessage({ event, data: dataLines.join('\n') })
        }
        match = /\r?\n\r?\n/.exec(buffer)
      }
    },
    flush() {
      if (buffer.trim().length > 0) {
        const block = buffer
        buffer = ''
        let event = 'message'
        const dataLines: string[] = []
        for (const line of block.split(/\r?\n/)) {
          if (!line || line.startsWith(':')) continue
          const colon = line.indexOf(':')
          const field = colon === -1 ? line : line.slice(0, colon)
          let value = colon === -1 ? '' : line.slice(colon + 1)
          if (value.startsWith(' ')) value = value.slice(1)
          if (field === 'event') event = value
          else if (field === 'data') dataLines.push(value)
        }
        if (dataLines.length > 0) onMessage({ event, data: dataLines.join('\n') })
      }
    },
  }
}

type ConnectOptions = {
  signal?: AbortSignal
  onEvent: (event: NotificationStreamEvent) => void
  onOpen?: () => void
  fetchImpl?: typeof fetch
}

function parseStreamEvent(message: SseMessage): NotificationStreamEvent | null {
  if (message.event !== 'notification' && message.event !== 'read') return null
  try {
    return { event: message.event, data: JSON.parse(message.data) } as NotificationStreamEvent
  } catch {
    return null
  }
}

export class NotificationStreamError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'NotificationStreamError'
    this.status = status
  }
}

/**
 * Opens the authenticated SSE stream via fetch (EventSource cannot send
 * Authorization headers). Refreshes the access token once on 401.
 * Resolves when the stream closes; rejects on network/HTTP errors or abort.
 */
export async function connectNotificationStream(options: ConnectOptions): Promise<void> {
  const fetchFn = options.fetchImpl ?? fetch

  const request = (token: string | null) =>
    fetchFn(resolveNotificationStreamUrl(), {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: options.signal,
      cache: 'no-store',
    })

  const initialToken = getSessionBridge()?.getAccessToken() ?? null
  let response = await request(initialToken)
  if (response.status === 401) {
    const newToken = await refreshAccessToken()
    if (newToken) {
      response = await request(newToken)
      if (response.status === 401) {
        getSessionBridge()?.clearSession()
      }
    } else if (getSessionBridge()?.getAccessToken() === initialToken) {
      getSessionBridge()?.clearSession()
    }
  }
  if (!response.ok || !response.body) {
    throw new NotificationStreamError(`Notification stream failed with status ${response.status}`, response.status)
  }

  options.onOpen?.()

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const parser = createSseParser((message) => {
    const parsed = parseStreamEvent(message)
    if (parsed) options.onEvent(parsed)
  })

  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      if (value) parser.push(decoder.decode(value, { stream: true }))
    }
    const tail = decoder.decode()
    if (tail) parser.push(tail)
    parser.flush()
  } finally {
    reader.releaseLock()
  }
}
