import type { JwtService } from '@nestjs/jwt';
import type { Namespace, Socket } from 'socket.io';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface.js';
import { UserRole } from '../users/user-role.enum.js';
import type { User } from '../users/user.entity.js';
import type { UsersService } from '../users/users.service.js';
import type { ChatMessage } from './chat-message.entity.js';
import { ChatGateway } from './chat.gateway.js';
import type { ChatService } from './chat.service.js';
import type { ChatSendAck, ChatUser } from './chat.types.js';

type Middleware = (socket: Socket, next: (error?: Error) => void) => void;

const chatUser: ChatUser = {
  id: 2,
  name: 'Regular User',
  email: 'user@example.com',
  role: UserRole.USER,
};

const adminUser: ChatUser = {
  id: 1,
  name: 'Admin User',
  email: 'admin@example.com',
  role: UserRole.ADMIN,
};

const dbUser = {
  ...chatUser,
  isActive: true,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
} as User;

const message: ChatMessage = {
  id: 10,
  content: 'Hello',
  author: dbUser,
  authorId: dbUser.id,
  createdAt: new Date('2026-01-01T10:00:00.000Z'),
};

function createSocket(id: string, overrides?: Partial<Socket>): Socket {
  return {
    id,
    handshake: { auth: {}, headers: {} },
    data: {},
    disconnect: vi.fn(),
    emit: vi.fn(),
    ...overrides,
  } as unknown as Socket;
}

describe('ChatGateway', () => {
  let middleware: Middleware | undefined;
  let server: { use: ReturnType<typeof vi.fn>; emit: ReturnType<typeof vi.fn> };
  let chatService: { create: ReturnType<typeof vi.fn> };
  let jwtService: { verifyAsync: ReturnType<typeof vi.fn> };
  let usersService: { findById: ReturnType<typeof vi.fn> };
  let gateway: ChatGateway;

  function runMiddleware(socket: Socket): Promise<Error | undefined> {
    return new Promise((resolve) => {
      if (!middleware) {
        resolve(new Error('Middleware was not registered'));
        return;
      }
      middleware(socket, (error) => resolve(error));
    });
  }

  beforeEach(() => {
    middleware = undefined;
    server = {
      use: vi.fn((handler: Middleware) => {
        middleware = handler;
      }),
      emit: vi.fn(),
    };
    chatService = { create: vi.fn(async () => message) };
    jwtService = { verifyAsync: vi.fn() };
    usersService = { findById: vi.fn(async () => dbUser) };
    gateway = new ChatGateway(
      chatService as unknown as ChatService,
      jwtService as unknown as JwtService,
      usersService as unknown as UsersService,
    );
    gateway.afterInit(server as unknown as Namespace);
  });

  afterEach(() => {
    gateway.onModuleDestroy();
  });

  it('rejects socket connections without a token', async () => {
    const error = await runMiddleware(createSocket('s1'));

    expect(error?.message).toBe('Authentication is required');
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('rejects a socket connection with an invalid token', async () => {
    jwtService.verifyAsync.mockRejectedValueOnce(new Error('jwt expired'));
    const socket = createSocket('s1', {
      handshake: {
        auth: { token: 'bad-token' },
        headers: {},
      } as unknown as Socket['handshake'],
    });

    const error = await runMiddleware(socket);

    expect(error?.message).toBe('The access token is invalid or has expired');
    expect(socket.data.user).toBeUndefined();
  });

  it('rejects a socket for a deactivated user', async () => {
    jwtService.verifyAsync.mockResolvedValueOnce({
      sub: String(chatUser.id),
      email: chatUser.email,
      role: chatUser.role,
      exp: Math.floor(Date.now() / 1000) + 60,
    } satisfies JwtPayload);
    usersService.findById.mockResolvedValueOnce(
      Object.assign({}, dbUser, { isActive: false }),
    );
    const socket = createSocket('s1', {
      handshake: {
        auth: { token: 'valid-token' },
        headers: {},
      } as unknown as Socket['handshake'],
    });

    const error = await runMiddleware(socket);

    expect(error?.message).toBe('The user no longer has access');
  });

  it('authenticates a valid handshake token and stores the safe user snapshot', async () => {
    const expiresAtSeconds = Math.floor(Date.now() / 1000) + 120;
    jwtService.verifyAsync.mockResolvedValueOnce({
      sub: String(chatUser.id),
      email: chatUser.email,
      role: chatUser.role,
      exp: expiresAtSeconds,
    } satisfies JwtPayload);
    const socket = createSocket('s1', {
      handshake: {
        auth: { token: `Bearer valid-token` },
        headers: {},
      } as unknown as Socket['handshake'],
    });

    const error = await runMiddleware(socket);

    expect(error).toBeUndefined();
    expect(jwtService.verifyAsync).toHaveBeenCalledWith('valid-token');
    expect(usersService.findById).toHaveBeenCalledWith(chatUser.id);
    expect(socket.data.user).toEqual(chatUser);
    expect(socket.data.tokenExpiresAt).toBe(expiresAtSeconds * 1000);
  });

  it('broadcasts presence, new messages, typing updates and disconnects', async () => {
    const userSocket = createSocket('user-socket');
    userSocket.data.user = chatUser;
    userSocket.data.tokenExpiresAt = null;
    const adminSocket = createSocket('admin-socket');
    adminSocket.data.user = adminUser;
    adminSocket.data.tokenExpiresAt = null;

    gateway.handleConnection(userSocket);
    expect(server.emit).toHaveBeenLastCalledWith('presence:online', {
      data: [chatUser],
    });

    gateway.handleConnection(adminSocket);
    expect(server.emit).toHaveBeenLastCalledWith('presence:online', {
      data: [adminUser, chatUser],
    });

    const ack = vi.fn<(response: ChatSendAck) => void>();
    await gateway.handleMessageSend(userSocket, { content: 'Hello' }, ack);

    expect(usersService.findById).toHaveBeenCalledWith(chatUser.id);
    expect(chatService.create).toHaveBeenCalledWith(chatUser.id, 'Hello');
    expect(server.emit).toHaveBeenCalledWith('message:new', { data: message });
    expect(ack).toHaveBeenCalledWith({ ok: true, data: message });

    gateway.handleTyping(adminSocket, { isTyping: true });
    expect(server.emit).toHaveBeenCalledWith('typing:update', {
      data: { user: adminUser, isTyping: true },
    });
    gateway.handleTyping(adminSocket, { isTyping: false });
    expect(server.emit).toHaveBeenLastCalledWith('typing:update', {
      data: { user: adminUser, isTyping: false },
    });

    gateway.handleDisconnect(userSocket);
    expect(server.emit).toHaveBeenLastCalledWith('presence:online', {
      data: [adminUser],
    });
  });

  it('returns an error ack instead of throwing when sending fails', async () => {
    const socket = createSocket('s1');
    socket.data.user = chatUser;
    socket.data.tokenExpiresAt = null;
    chatService.create.mockRejectedValueOnce(
      new Error('Message content must be a string'),
    );
    const ack = vi.fn<(response: ChatSendAck) => void>();

    await gateway.handleMessageSend(socket, { content: 123 }, ack);

    expect(server.emit).not.toHaveBeenCalledWith(
      'message:new',
      expect.anything(),
    );
    expect(ack).toHaveBeenCalledWith({
      ok: false,
      error: 'Message content must be a string',
    });
  });
});
