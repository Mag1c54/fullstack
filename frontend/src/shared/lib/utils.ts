import type { Dayjs } from 'dayjs'
import { APP_CURRENCY, APP_LOCALE, DEFAULT_PAYMENT_CURRENCY } from '@/shared/config/env'

export function getErrorMessage(error: unknown): string {
  if (typeof error === 'string') return error
  if (error && typeof error === 'object') {
    const e = error as {
      message?: string | string[]
      response?: { data?: { message?: string | string[]; error?: string } }
    }
    const msg = e.response?.data?.message ?? e.message
    if (Array.isArray(msg)) return msg.join('; ')
    if (typeof msg === 'string') return msg
    if (typeof e.response?.data?.error === 'string') return e.response.data.error
  }
  return 'Something went wrong'
}

export function formatDate(value?: string | null): string {
  if (!value) return '-'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleString(APP_LOCALE)
}

export function formatMoney(value: number | string | null | undefined): string {
  if (value === null || value === undefined) return '-'
  const n = typeof value === 'string' ? Number(value) : value
  if (Number.isNaN(n)) return String(value)
  return new Intl.NumberFormat(APP_LOCALE, { style: 'currency', currency: APP_CURRENCY }).format(n)
}

export function toDateRangeParams(range?: [Dayjs | null, Dayjs | null] | null) {
  return {
    dateFrom: range?.[0] ? range[0].startOf('day').toISOString() : undefined,
    dateTo: range?.[1] ? range[1].endOf('day').toISOString() : undefined,
  }
}

export function formatMinorMoney(amountMinor: number | null | undefined, currency = DEFAULT_PAYMENT_CURRENCY): string {
  if (amountMinor === null || amountMinor === undefined) return '-'
  const amount = amountMinor / 100
  return new Intl.NumberFormat(APP_LOCALE, { style: 'currency', currency }).format(amount)
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}
