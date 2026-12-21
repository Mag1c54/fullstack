import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bearer,
  closeTestApp,
  createTestApp,
  login,
} from './utils/test-app.js';

interface ChatAuthorView {
  id: number;
  name: string;
  email: string;
  role: string;
  passwordHash?: string;
}

interface ChatMessageView {
  id: number;
  content: string;
  authorId: number;
  author: ChatAuthorView;
  createdAt: string;
}

type ChatSendAck =
  { ok: true; data: ChatMessageView } | { ok: false; error: string };

function waitForEvent<T>(
  socket: Socket,
  event: string,
  predicate: (payload: T) => boolean = () => true,
  timeoutMs = 5000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for socket event ${event}`));
    }, timeoutMs);

    const handler = (payload: T) => {
      if (!predicate(payload)) {
        return;
      }
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(payload);
    };

    socket.on(event, handler);
  });
}

function connectSocket(url: string, token?: string): Promise<Socket> {
  const socket = io(`${url}/chat`, {
    path: '/socket.io',
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
    auth: token ? { token } : {},
  });

  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', (error) => {
      socket.close();
      reject(error);
    });
  });
}

function connectSocketExpectError(
  url: string,
  token?: string,
): Promise<string> {
  const socket = io(`${url}/chat`, {
    path: '/socket.io',
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
    auth: token ? { token } : {},
  });

  return new Promise((resolve, reject) => {
    socket.once('connect', () => {
      socket.close();
      reject(new Error('Expected the socket connection to be rejected'));
    });
    socket.once('connect_error', (error) => {
      socket.close();
      resolve(error.message);
    });
  });
}

describe('Chat API and Socket.IO gateway (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let adminToken: string;
  let userToken: string;
  let adminId: number;
  let userId: number;
  const openSockets: Socket[] = [];

  async function connect(url: string, token: string): Promise<Socket> {
    const socket = await connectSocket(url, token);
    openSockets.push(socket);
    return socket;
  }

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;

    adminToken = await login(app, 'admin@example.com', 'Admin123!');
    userToken = await login(app, 'user@example.com', 'User123!');

    const adminMe = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set(bearer(adminToken))
      .expect(200);
    adminId = adminMe.body.data.id as number;

    const userMe = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set(bearer(userToken))
      .expect(200);
    userId = userMe.body.data.id as number;
  });

  afterAll(async () => {
    for (const socket of openSockets) {
      socket.disconnect();
    }
    await closeTestApp(app);
  });

  it('requires authentication and validates chat messages', async () => {
    await request(app.getHttpServer()).get('/api/v1/chat/messages').expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/chat/messages')
      .send({ content: 'No token' })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/chat/messages')
      .set(bearer(userToken))
      .send({ content: '   ' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/chat/messages')
      .set(bearer(userToken))
      .send({ content: 'x'.repeat(2001) })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/chat/messages')
      .set(bearer(userToken))
      .send({ content: 'Valid', extra: 'nope' })
      .expect(400);
  });

  it('creates a message via REST, trims content and exposes the author', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/chat/messages')
      .set(bearer(userToken))
      .send({ content: '  Hello from REST  ' })
      .expect(201);

    const message = response.body.data as ChatMessageView;
    expect(message).toMatchObject({
      content: 'Hello from REST',
      authorId: userId,
      author: {
        id: userId,
        email: 'user@example.com',
        role: 'user',
      },
    });
    expect(message.id).toEqual(expect.any(Number));
    expect(message.createdAt).toEqual(expect.any(String));
    expect(message.author.passwordHash).toBeUndefined();
  });

  it('lists messages newest first with pagination and authors', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/chat/messages')
      .set(bearer(adminToken))
      .send({ content: 'Second message' })
      .expect(201);

    const firstPage = await request(app.getHttpServer())
      .get('/api/v1/chat/messages?page=1&limit=1')
      .set(bearer(userToken))
      .expect(200);

    expect(firstPage.body.data).toHaveLength(1);
    expect(firstPage.body.data[0]).toMatchObject({
      content: 'Second message',
      authorId: adminId,
      author: { id: adminId, email: 'admin@example.com' },
    });
    expect(firstPage.body.meta).toMatchObject({
      page: 1,
      limit: 1,
      total: 2,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false,
    });

    const secondPage = await request(app.getHttpServer())
      .get('/api/v1/chat/messages?page=2&limit=1')
      .set(bearer(userToken))
      .expect(200);

    expect(secondPage.body.data[0].content).toBe('Hello from REST');
    expect(secondPage.body.meta).toMatchObject({
      page: 2,
      hasNextPage: false,
      hasPreviousPage: true,
    });
  });

  it('rejects socket connections without a valid token', async () => {
    await expect(connectSocketExpectError(baseUrl)).resolves.toContain(
      'Authentication is required',
    );
    await expect(
      connectSocketExpectError(baseUrl, 'not-a-real-token'),
    ).resolves.toContain('The access token is invalid or has expired');
  });

  it('broadcasts presence, messages and typing updates between sockets', async () => {
    const userSocket = await connect(baseUrl, userToken);

    const presencePromise = waitForEvent<{ data: ChatAuthorView[] }>(
      userSocket,
      'presence:online',
      (payload) => payload.data.length === 2,
    );
    const adminSocket = await connect(baseUrl, adminToken);
    const presence = await presencePromise;

    expect(presence.data.map((user) => user.id).sort((a, b) => a - b)).toEqual(
      [adminId, userId].sort((a, b) => a - b),
    );
    expect(presence.data.every((user) => user.passwordHash === undefined)).toBe(
      true,
    );

    const adminMessagePromise = waitForEvent<{ data: ChatMessageView }>(
      adminSocket,
      'message:new',
      (payload) => payload.data.content === 'Live hello',
    );
    const typingPromise = waitForEvent<{
      data: { user: ChatAuthorView; isTyping: boolean };
    }>(
      adminSocket,
      'typing:update',
      (payload) => payload.data.user.id === userId && payload.data.isTyping,
    );

    const ack = await new Promise<ChatSendAck>((resolve) => {
      userSocket.emit('message:send', { content: 'Live hello' }, resolve);
    });

    expect(ack).toMatchObject({
      ok: true,
      data: {
        content: 'Live hello',
        authorId: userId,
        author: { id: userId, email: 'user@example.com' },
      },
    });
    if (!ack.ok) {
      throw new Error(ack.error);
    }

    const broadcast = await adminMessagePromise;
    expect(broadcast.data.id).toBe(ack.data.id);

    userSocket.emit('typing', { isTyping: true });
    const typing = await typingPromise;
    expect(typing.data).toMatchObject({
      user: {
        id: userId,
        name: 'Demo Customer',
        email: 'user@example.com',
        role: 'user',
      },
      isTyping: true,
    });

    const stopTypingPromise = waitForEvent<{
      data: { user: ChatAuthorView; isTyping: boolean };
    }>(
      adminSocket,
      'typing:update',
      (payload) => payload.data.user.id === userId && !payload.data.isTyping,
    );
    userSocket.emit('typing', { isTyping: false });
    await stopTypingPromise;

    const persisted = await request(app.getHttpServer())
      .get('/api/v1/chat/messages?page=1&limit=1')
      .set(bearer(userToken))
      .expect(200);
    expect(persisted.body.data[0]).toMatchObject({
      id: ack.data.id,
      content: 'Live hello',
    });
    expect(persisted.body.meta.total).toBe(3);

    userSocket.disconnect();
    adminSocket.disconnect();
  });

  it('broadcasts a message created through REST to connected sockets', async () => {
    const socket = await connect(baseUrl, adminToken);
    const messagePromise = waitForEvent<{ data: ChatMessageView }>(
      socket,
      'message:new',
      (payload) => payload.data.content === 'Broadcast from HTTP',
    );

    const response = await request(app.getHttpServer())
      .post('/api/v1/chat/messages')
      .set(bearer(userToken))
      .send({ content: 'Broadcast from HTTP' })
      .expect(201);

    const event = await messagePromise;
    expect(event.data.id).toBe(response.body.data.id);
    expect(event.data.authorId).toBe(userId);
    socket.disconnect();
  });

  it('disconnects a socket when its access token expires', async () => {
    const jwtService = app.get(JwtService);
    const expiringToken = await jwtService.signAsync(
      {
        sub: String(userId),
        email: 'user@example.com',
        role: 'user',
      },
      { expiresIn: '2s' },
    );

    const socket = await connect(baseUrl, expiringToken);
    const disconnectPromise = waitForEvent<string>(
      socket,
      'disconnect',
      () => true,
      6000,
    );

    await expect(disconnectPromise).resolves.toBe('io server disconnect');
  });
});
