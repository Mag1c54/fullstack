import dayjs from 'dayjs'
import { describe, expect, it } from 'vitest'
import { formatDate, formatMoney, getErrorMessage, toDateRangeParams } from './utils'

describe('getErrorMessage', () => {
  it('returns plain string errors as-is', () => {
    expect(getErrorMessage('Network error')).toBe('Network error')
  })

  it('prefers backend response message over error.message', () => {
    const error = {
      message: 'Request failed with status code 400',
      response: { data: { message: 'Email is already taken', error: 'Conflict' } },
    }

    expect(getErrorMessage(error)).toBe('Email is already taken')
  })

  it('joins validation message arrays', () => {
    const error = {
      response: { data: { message: ['email must be an email', 'password too short'] } },
    }

    expect(getErrorMessage(error)).toBe('email must be an email; password too short')
  })

  it('falls back to response error field when message is missing', () => {
    const error = { response: { data: { error: 'Bad Request' } } }

    expect(getErrorMessage(error)).toBe('Bad Request')
  })

  it('uses Error.message when response data is absent', () => {
    expect(getErrorMessage(new Error('Something broke'))).toBe('Something broke')
  })

  it('returns a generic fallback for unknown values', () => {
    expect(getErrorMessage(null)).toBe('Something went wrong')
    expect(getErrorMessage({})).toBe('Something went wrong')
    expect(getErrorMessage(42)).toBe('Something went wrong')
  })
})

describe('formatDate', () => {
  it('returns a dash for empty values', () => {
    expect(formatDate()).toBe('-')
    expect(formatDate(null)).toBe('-')
    expect(formatDate('')).toBe('-')
  })

  it('returns the original value for invalid dates', () => {
    expect(formatDate('not-a-date')).toBe('not-a-date')
  })

  it('formats valid ISO dates with the current locale', () => {
    const value = '2026-01-15T10:30:00.000Z'

    expect(formatDate(value)).toBe(new Date(value).toLocaleString())
  })
})

describe('formatMoney', () => {
  it('returns a dash for nullish values', () => {
    expect(formatMoney(null)).toBe('-')
    expect(formatMoney(undefined)).toBe('-')
  })

  it('formats numbers and numeric strings as USD', () => {
    expect(formatMoney(1234.5)).toBe('$1,234.50')
    expect(formatMoney('10')).toBe('$10.00')
  })

  it('returns the original string when the value is not numeric', () => {
    expect(formatMoney('free')).toBe('free')
  })
})

describe('toDateRangeParams', () => {
  it('returns undefined bounds when the range is empty', () => {
    expect(toDateRangeParams(null)).toEqual({ dateFrom: undefined, dateTo: undefined })
    expect(toDateRangeParams([null, null])).toEqual({ dateFrom: undefined, dateTo: undefined })
  })

  it('expands the range to full days in ISO format', () => {
    const from = dayjs('2026-01-15T12:30:00')
    const to = dayjs('2026-01-16T08:00:00')

    expect(toDateRangeParams([from, to])).toEqual({
      dateFrom: from.startOf('day').toISOString(),
      dateTo: to.endOf('day').toISOString(),
    })
  })
})
