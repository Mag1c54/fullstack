import type { UserRole } from '../users/user-role.enum.js';
import type { ChatMessage } from './chat-message.entity.js';

export interface ChatUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
}

export interface ChatMessagePayload {
  data: ChatMessage;
}

export interface ChatPresencePayload {
  data: ChatUser[];
}

export interface ChatTypingPayload {
  data: {
    user: ChatUser;
    isTyping: boolean;
  };
}

export type ChatSendAck =
  { ok: true; data: ChatMessage } | { ok: false; error: string };
