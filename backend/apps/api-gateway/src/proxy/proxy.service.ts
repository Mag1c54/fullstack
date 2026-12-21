import { BadGatewayException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { JwtService } from '@nestjs/jwt';
import type { Request, Response } from 'express';
import { firstValueFrom } from 'rxjs';
import { pipeline } from 'node:stream/promises';
import { isUserRole } from '@app/common/common/enums/user-role.enum.js';
import type { RequestWithContext } from '@app/common/common/interfaces/request-with-context.interface.js';
import { getTraceId } from '@app/common/tracing/trace-context.js';

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

const STRIPPED_CLIENT_HEADERS = new Set([
  'host',
  'x-internal-token',
  'x-user-id',
  'x-user-role',
  'x-user-email',
  'x-user-name',
]);

interface AccessTokenPayload {
  sub?: string;
  email?: string;
  name?: string;
  role?: string;
  type?: string;
}

type ServiceKey = 'auth' | 'employee' | 'task' | 'notification';

interface RouteMatch {
  service: ServiceKey;
  timeoutMs: number;
}

@Injectable()
export class ProxyService {
  private readonly jwtService: JwtService;
  private readonly internalApiKey: string;

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {
    this.jwtService = new JwtService({
      secret: configService.get<string>('jwt.secret') ?? '',
    });
    this.internalApiKey = configService.getOrThrow<string>('security.internalApiKey');
  }

  async proxy(request: Request, response: Response): Promise<void> {
    const match = this.resolveRoute(request.path);
    if (!match) {
      throw new NotFoundException(`Route ${request.method} ${request.path} was not found`);
    }

    const baseUrl = this.serviceUrl(match.service).replace(/\/$/, '');
    const targetUrl = `${baseUrl}${request.originalUrl}`;
    const headers = await this.buildForwardHeaders(request);
    const data = this.buildRequestBody(request);
    const hasMultipart =
      typeof request.headers['content-type'] === 'string' &&
      request.headers['content-type'].toLowerCase().includes('multipart/form-data');
    const timeout = hasMultipart
      ? Math.max(match.timeoutMs, 30_000)
      : match.timeoutMs;

    let downstream;
    try {
      downstream = await firstValueFrom(
        this.httpService.request({
          method: request.method as
            | 'GET'
            | 'POST'
            | 'PUT'
            | 'PATCH'
            | 'DELETE'
            | 'HEAD'
            | 'OPTIONS',
          url: targetUrl,
          headers,
          data,
          timeout,
          responseType: 'stream',
          validateStatus: () => true,
          decompress: false,
          maxBodyLength: Infinity,
          maxContentLength: Infinity,
          maxRedirects: 0,
        }),
      );
    } catch (error) {
      // Only network/connection failures reach this branch: HTTP error statuses
      // are returned by validateStatus and proxied with their body untouched.
      const message = error instanceof Error ? error.message : 'upstream request failed';
      throw new BadGatewayException(
        `Upstream service ${match.service} is unavailable: ${message}`,
      );
    }

    response.status(downstream.status);
    for (const [name, value] of Object.entries(downstream.headers)) {
      const lower = name.toLowerCase();
      if (value === undefined || HOP_BY_HOP_HEADERS.has(lower)) {
        continue;
      }
      response.setHeader(name, value as string | string[]);
    }

    const traceId = getTraceId() ?? (request as RequestWithContext).traceId;
    if (traceId && !response.getHeader('x-trace-id')) {
      response.setHeader('x-trace-id', traceId);
    }

    if (request.method === 'HEAD') {
      downstream.data?.destroy?.();
      response.end();
      return;
    }

    try {
      await pipeline(downstream.data, response);
    } catch {
      if (response.headersSent) {
        response.destroy();
      } else {
        throw new NotFoundException('Upstream response stream failed');
      }
    }
  }

  private resolveRoute(rawPath: string): RouteMatch | null {
    const path = rawPath.split('?')[0] || '/';
    const defaultTimeoutMs =
      this.configService.get<number>('services.requestTimeoutMs') ?? 5000;

    const matches = (prefix: string): boolean =>
      path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}-`);

    if (
      matches('/api/v1/auth') ||
      matches('/api/v1/users') ||
      matches('/api/v1/audit-logs') ||
      matches('/api/v1/products') ||
      matches('/api/v2/products') ||
      matches('/api/v1/orders') ||
      matches('/api/v1/chat') ||
      matches('/api/v1/health') ||
      matches('/api/docs')
    ) {
      return { service: 'auth', timeoutMs: defaultTimeoutMs };
    }

    if (matches('/api/v1/departments') || matches('/api/v1/employees')) {
      return { service: 'employee', timeoutMs: defaultTimeoutMs };
    }

    if (matches('/api/v1/tasks')) {
      return { service: 'task', timeoutMs: defaultTimeoutMs };
    }

    if (matches('/api/v1/notifications')) {
      return { service: 'notification', timeoutMs: defaultTimeoutMs };
    }

    return null;
  }

  private serviceUrl(service: ServiceKey): string {
    switch (service) {
      case 'auth':
        return this.configService.getOrThrow<string>('services.authUrl');
      case 'employee':
        return this.configService.getOrThrow<string>('services.employeeUrl');
      case 'task':
        return this.configService.getOrThrow<string>('services.taskUrl');
      case 'notification':
        return this.configService.getOrThrow<string>('services.notificationUrl');
    }
  }

  private async buildForwardHeaders(
    request: Request,
  ): Promise<Record<string, string | string[]>> {
    const headers: Record<string, string | string[]> = {};

    for (const [key, value] of Object.entries(request.headers)) {
      const lower = key.toLowerCase();
      if (
        value === undefined ||
        HOP_BY_HOP_HEADERS.has(lower) ||
        STRIPPED_CLIENT_HEADERS.has(lower) ||
        lower === 'x-request-id' ||
        lower === 'x-trace-id'
      ) {
        continue;
      }
      headers[lower] = value;
    }

    const context = request as RequestWithContext;
    const traceId = getTraceId() ?? context.traceId;
    if (traceId) {
      headers['x-trace-id'] = traceId;
    }
    const requestId = context.requestId ?? traceId;
    if (requestId) {
      headers['x-request-id'] = requestId;
    }

    const token = this.extractBearerToken(request.headers.authorization);
    if (token) {
      const identity = await this.verifyAccessToken(token);
      if (identity) {
        headers['x-user-id'] = String(identity.id);
        headers['x-user-role'] = identity.role;
        if (identity.email) {
          headers['x-user-email'] = identity.email;
        }
        if (identity.name) {
          headers['x-user-name'] = identity.name;
        }
        headers['x-internal-token'] = this.internalApiKey;
      }
    }

    return headers;
  }

  private extractBearerToken(
    authorization: string | string[] | undefined,
  ): string | null {
    const value = Array.isArray(authorization) ? authorization[0] : authorization;
    if (!value) {
      return null;
    }
    const [scheme, token] = value.split(' ');
    return scheme?.toLowerCase() === 'bearer' && token ? token : null;
  }

  private async verifyAccessToken(
    token: string,
  ): Promise<{ id: number; role: string; email?: string; name?: string } | null> {
    try {
      const payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token);
      if (payload.type === 'refresh') {
        return null;
      }
      const id = Number(payload.sub);
      if (!Number.isInteger(id) || id <= 0 || !isUserRole(payload.role)) {
        return null;
      }
      return {
        id,
        role: payload.role,
        email: payload.email,
        name: payload.name,
      };
    } catch {
      return null;
    }
  }

  private buildRequestBody(request: Request): Buffer | NodeJS.ReadableStream | undefined {
    if (request.method === 'GET' || request.method === 'HEAD') {
      return undefined;
    }

    const rawBody = (request as Request & { rawBody?: Buffer }).rawBody;
    if (rawBody && rawBody.length > 0) {
      return rawBody;
    }

    if (request.readableEnded) {
      const body = request.body as unknown;
      if (body === undefined || body === null) {
        return undefined;
      }
      if (typeof body === 'string') {
        return Buffer.from(body);
      }
      if (Buffer.isBuffer(body)) {
        return body;
      }
      if (typeof body === 'object' && Object.keys(body as object).length > 0) {
        return Buffer.from(JSON.stringify(body));
      }
      return undefined;
    }

    const contentLength = Number(request.headers['content-length'] ?? '0');
    const hasTransferEncoding = Boolean(request.headers['transfer-encoding']);
    if (contentLength > 0 || hasTransferEncoding) {
      return request;
    }

    return undefined;
  }
}
