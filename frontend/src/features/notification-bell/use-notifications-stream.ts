import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { connectNotificationStream, NotificationStreamError } from '@/shared/api/notifications-stream'
import { useSessionStore } from '@/entities/session/model'

const INITIAL_RETRY_DELAY_MS = 2000
const MAX_RETRY_DELAY_MS = 30000

/**
 * Keeps a live SSE connection to /api/v1/notifications/stream while the user is
 * authenticated. Incoming notifications update the unread badge and refresh the
 * notifications list; reconnects with exponential backoff.
 */
export function useNotificationsStream() {
  const queryClient = useQueryClient()
  const accessToken = useSessionStore((s) => s.accessToken)

  useEffect(() => {
    if (!accessToken) return

    const controller = new AbortController()
    let stopped = false
    let retryDelay = INITIAL_RETRY_DELAY_MS
    let timer: ReturnType<typeof setTimeout> | null = null

    const scheduleRetry = () => {
      if (stopped) return
      timer = setTimeout(() => {
        timer = null
        void run()
      }, retryDelay)
      retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY_MS)
    }

    const run = async () => {
      try {
        await connectNotificationStream({
          signal: controller.signal,
          onOpen: () => {
            retryDelay = INITIAL_RETRY_DELAY_MS
          },
          onEvent: (event) => {
            retryDelay = INITIAL_RETRY_DELAY_MS
            if (event.event === 'notification') {
              queryClient.setQueryData<number>(['notifications', 'unread-count'], event.data.unreadCount)
              void queryClient.invalidateQueries({ queryKey: ['notifications', 'list'] })
            } else {
              void queryClient.invalidateQueries({ queryKey: ['notifications'] })
            }
          },
        })
        if (!stopped) scheduleRetry()
      } catch (error) {
        if (stopped || controller.signal.aborted) return
        if (error instanceof NotificationStreamError && error.status === 401) return
        scheduleRetry()
      }
    }

    void run()

    return () => {
      stopped = true
      if (timer) clearTimeout(timer)
      controller.abort()
    }
  }, [accessToken, queryClient])
}
