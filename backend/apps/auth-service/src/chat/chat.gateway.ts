import { OnModuleDestroy } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { SkipThrottle } from '@nestjs/throttler';
import {
  Ack,
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface.js';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import { UsersService } from '../users/users.service.js';
import { ChatMessage } from './chat-message.entity.js';
import { CHAT_TYPING_TIMEOUT_MS } from './chat.constants.js';
import { ChatService } from './chat.service.js';
import type { ChatSendAck, ChatTypingPayload, ChatUser } from './chat.types.js';

interface OnlineEntry {
  user: ChatUser;
  sockets: Set<string>;
}

@Public()
@SkipThrottle()
@WebSocketGateway({ namespace: '/chat' })
export class ChatGateway
  implements
    OnGatewayInit,
    OnGatewayConnection,
    OnGatewayDisconnect,
    OnModuleDestroy
{
  private readonly onlineUsers = new Map<number, OnlineEntry>();
  private readonly expiryTimers = new Map<string, NodeJS.Timeout>();
  private readonly typingTimers = new Map<string, NodeJS.Timeout>();
  private readonly typingSockets = new Set<string>();

  @WebSocketServer()
  private server?: Namespace;

  constructor(
    private readonly chatService: ChatService,
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
  ) {}

  afterInit(server: Namespace): void {
    this.server = server;
    server.use((socket, next) => {
      this.authenticate(socket)
        .then(() => next())
        .catch((error: unknown) => {
          next(
            error instanceof Error ? error : new Error('Authentication failed'),
          );
        });
    });
  }

  handleConnection(client: Socket): void {
    const user = this.getUser(client);
    if (!user) {
      client.disconnect(true);
      return;
    }

    const expiresAt = this.getTokenExpiry(client);
    if (expiresAt !== null && expiresAt <= Date.now()) {
      client.disconnect(true);
      return;
    }

    const entry = this.onlineUsers.get(user.id);
    if (entry) {
      entry.user = user;
      entry.sockets.add(client.id);
    } else {
      this.onlineUsers.set(user.id, { user, sockets: new Set([client.id]) });
    }

    if (expiresAt !== null) {
      const timer = setTimeout(() => {
        this.expiryTimers.delete(client.id);
        client.disconnect(true);
      }, expiresAt - Date.now());
      timer.unref?.();
      this.expiryTimers.set(client.id, timer);
    }

    this.broadcastPresence();
  }

  handleDisconnect(client: Socket): void {
    this.clearExpiryTimer(client.id);
    const wasTyping = this.typingSockets.delete(client.id);
    this.clearTypingTimer(client.id);

    const user = this.getUser(client);
    if (!user) {
      return;
    }

    const entry = this.onlineUsers.get(user.id);
    if (entry) {
      entry.sockets.delete(client.id);
      if (entry.sockets.size === 0) {
        this.onlineUsers.delete(user.id);
      }
    }

    if (wasTyping) {
      this.server?.emit('typing:update', { data: { user, isTyping: false } });
    }

    this.broadcastPresence();
  }

  @SubscribeMessage('message:send')
  async handleMessageSend(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: unknown,
    @Ack() ack?: (response: ChatSendAck) => void,
  ): Promise<void> {
    const respond = (response: ChatSendAck) => {
      if (typeof ack === 'function') {
        ack(response);
      }
    };

    const user = this.getUser(client);
    if (!user) {
      respond({ ok: false, error: 'Authentication is required' });
      return;
    }

    const expiresAt = this.getTokenExpiry(client);
    if (expiresAt !== null && expiresAt <= Date.now()) {
      respond({
        ok: false,
        error: 'The access token is invalid or has expired',
      });
      client.disconnect(true);
      return;
    }

    try {
      const activeUser = await this.usersService.findById(user.id);
      if (!activeUser || !activeUser.isActive) {
        respond({ ok: false, error: 'The user no longer has access' });
        client.disconnect(true);
        return;
      }

      const content =
        typeof payload === 'object' && payload !== null && 'content' in payload
          ? (payload as { content?: unknown }).content
          : undefined;
      const message = await this.chatService.create(user.id, content);
      this.broadcastMessage(message);
      respond({ ok: true, data: message });
    } catch (error) {
      respond({
        ok: false,
        error:
          error instanceof Error ? error.message : 'Failed to send message',
      });
    }
  }

  @SubscribeMessage('typing')
  handleTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: unknown,
  ): void {
    const user = this.getUser(client);
    if (!user || !this.server) {
      return;
    }

    const expiresAt = this.getTokenExpiry(client);
    if (expiresAt !== null && expiresAt <= Date.now()) {
      client.disconnect(true);
      return;
    }

    const isTyping =
      typeof payload === 'object' &&
      payload !== null &&
      'isTyping' in payload &&
      (payload as { isTyping?: unknown }).isTyping === true;

    this.clearTypingTimer(client.id);
    if (!isTyping) {
      this.typingSockets.delete(client.id);
      this.server.emit('typing:update', {
        data: { user, isTyping: false },
      } satisfies ChatTypingPayload);
      return;
    }

    this.typingSockets.add(client.id);
    const timer = setTimeout(() => {
      this.clearTypingTimer(client.id);
      if (this.typingSockets.delete(client.id)) {
        this.server?.emit('typing:update', {
          data: { user, isTyping: false },
        } satisfies ChatTypingPayload);
      }
    }, CHAT_TYPING_TIMEOUT_MS);
    timer.unref?.();
    this.typingTimers.set(client.id, timer);

    this.server.emit('typing:update', {
      data: { user, isTyping: true },
    } satisfies ChatTypingPayload);
  }

  broadcastMessage(message: ChatMessage): void {
    this.server?.emit('message:new', { data: message });
  }

  onModuleDestroy(): void {
    for (const timer of this.expiryTimers.values()) {
      clearTimeout(timer);
    }
    this.expiryTimers.clear();
    for (const timer of this.typingTimers.values()) {
      clearTimeout(timer);
    }
    this.typingTimers.clear();
    this.typingSockets.clear();
    this.onlineUsers.clear();
  }

  private async authenticate(socket: Socket): Promise<void> {
    const token = this.extractToken(socket);
    if (!token) {
      throw new Error('Authentication is required');
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token);
    } catch {
      throw new Error('The access token is invalid or has expired');
    }

    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new Error('The access token is invalid');
    }

    const user = await this.usersService.findById(userId);
    if (!user || !user.isActive) {
      throw new Error('The user no longer has access');
    }

    socket.data.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    } satisfies ChatUser;
    socket.data.tokenExpiresAt =
      typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  }

  private extractToken(socket: Socket): string | null {
    const auth = socket.handshake.auth as { token?: unknown } | undefined;
    if (typeof auth?.token === 'string' && auth.token.trim()) {
      return auth.token.trim().replace(/^Bearer\s+/i, '');
    }

    const header = socket.handshake.headers.authorization;
    if (typeof header === 'string') {
      const [scheme, value] = header.split(' ');
      if (scheme?.toLowerCase() === 'bearer' && value) {
        return value;
      }
    }

    return null;
  }

  private getUser(socket: Socket): ChatUser | null {
    return (socket.data.user as ChatUser | undefined) ?? null;
  }

  private getTokenExpiry(socket: Socket): number | null {
    const value = socket.data.tokenExpiresAt as number | null | undefined;
    return typeof value === 'number' ? value : null;
  }

  private broadcastPresence(): void {
    const data = [...this.onlineUsers.values()]
      .map((entry) => entry.user)
      .sort((a, b) => a.id - b.id);
    this.server?.emit('presence:online', { data });
  }

  private clearExpiryTimer(socketId: string): void {
    const timer = this.expiryTimers.get(socketId);
    if (timer) {
      clearTimeout(timer);
      this.expiryTimers.delete(socketId);
    }
  }

  private clearTypingTimer(socketId: string): void {
    const timer = this.typingTimers.get(socketId);
    if (timer) {
      clearTimeout(timer);
      this.typingTimers.delete(socketId);
    }
  }
}
