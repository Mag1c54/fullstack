import type { ChatMessage, ChatUser } from '@/shared/types/api'

export function mergeChatMessages(history: ChatMessage[] | undefined, live: ChatMessage[]): ChatMessage[] {
  const byId = new Map<number, ChatMessage>()
  for (const message of history ?? []) byId.set(message.id, message)
  for (const message of live) byId.set(message.id, message)
  return [...byId.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id - b.id)
}

export function getInitials(name?: string, email?: string): string {
  const source = (name || email || '?').trim()
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`.toUpperCase()
  }
  return source.slice(0, 2).toUpperCase()
}

export function isOwnMessage(message: ChatMessage, currentUserId?: number): boolean {
  return currentUserId !== undefined && (message.authorId === currentUserId || message.author?.id === currentUserId)
}

export function formatTypingText(users: ChatUser[], currentUserId?: number): string | null {
  const others = users.filter((user) => user.id !== currentUserId)
  if (others.length === 0) return null
  const names = others.map((user) => user.name || user.email).join(', ')
  return `${names} ${others.length === 1 ? 'is' : 'are'} typing...`
}
