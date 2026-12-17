import { describe, expect, it } from 'vitest'
import type { ChatMessage, ChatUser } from '@/shared/types/api'
import { formatTypingText, getInitials, isOwnMessage, mergeChatMessages } from './utils'

const baseMessage: ChatMessage = {
  id: 1,
  content: 'First',
  authorId: 1,
  author: {
    id: 1,
    name: 'Admin User',
    email: 'admin@example.com',
    role: 'admin',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  createdAt: '2026-01-01T10:00:00.000Z',
}

describe('chat utils', () => {
  it('merges history and live messages by id in ascending chronological order', () => {
    const newer = { ...baseMessage, id: 3, content: 'Newer', createdAt: '2026-01-01T10:02:00.000Z' }
    const older = { ...baseMessage, id: 2, content: 'Older', createdAt: '2026-01-01T10:01:00.000Z' }

    const merged = mergeChatMessages([newer, baseMessage], [older, { ...newer, content: 'Updated' }])

    expect(merged.map((message) => message.content)).toEqual(['First', 'Older', 'Updated'])
    expect(merged.map((message) => message.id)).toEqual([1, 2, 3])
  })

  it('derives initials from a name, falling back to email', () => {
    expect(getInitials('Admin User', 'admin@example.com')).toBe('AU')
    expect(getInitials('', 'user@example.com')).toBe('US')
    expect(getInitials(undefined, undefined)).toBe('?')
  })

  it('detects own messages by author column or relation', () => {
    expect(isOwnMessage(baseMessage, 1)).toBe(true)
    expect(isOwnMessage({ ...baseMessage, authorId: 2, author: { ...baseMessage.author, id: 1 } }, 1)).toBe(true)
    expect(isOwnMessage(baseMessage, 2)).toBe(false)
    expect(isOwnMessage(baseMessage, undefined)).toBe(false)
  })

  it('formats typing indicators for other users only', () => {
    const other = {
      id: 2,
      name: 'Regular User',
      email: 'user@example.com',
      role: 'user' as const,
    }
    const second = { ...other, id: 3, name: 'Manager User' }
    const currentUser: ChatUser = { id: 1, name: 'Admin User', email: 'admin@example.com', role: 'admin' }

    expect(formatTypingText([currentUser], currentUser.id)).toBeNull()
    expect(formatTypingText([currentUser, other], currentUser.id)).toBe('Regular User is typing...')
    expect(formatTypingText([other, second], currentUser.id)).toBe('Regular User, Manager User are typing...')
  })
})
