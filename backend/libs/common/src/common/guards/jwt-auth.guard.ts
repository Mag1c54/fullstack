import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { isUserRole, type UserRole } from '../enums/user-role.enum.js';
import type { RequestWithContext } from '../interfaces/request-with-context.interface.js';
import { timingSafeStringEqual } from '../security/constant-time.js';

interface AccessTokenPayload {
  sub?: string;
  email?: string;
  role?: string;
  name?: string;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly jwtService: JwtService;

  constructor(
    private readonly reflector: Reflector,
    private readonly configService: ConfigService,
  ) {
    this.jwtService = new JwtService({
      secret: configService.get<string>('jwt.secret') ?? '',
    });
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithContext>();

    // Trusted identity propagated by the API Gateway after it validates the JWT.
    // The gateway always strips client-supplied x-user-* headers first.
    const internalKey = this.configService.get<string>(
      'security.internalApiKey',
    );
    const incomingInternalKey = this.headerValue(
      request.headers['x-internal-token'],
    );
    if (
      internalKey &&
      timingSafeStringEqual(incomingInternalKey, internalKey)
    ) {
      const user = this.userFromHeaders(request);
      if (user) {
        request.user = user;
        return true;
      }
    }

    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('Authentication is required');
    }

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token);
    } catch {
      throw new UnauthorizedException(
        'The access token is invalid or has expired',
      );
    }

    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId <= 0 || !isUserRole(payload.role)) {
      throw new UnauthorizedException('The access token is invalid');
    }

    request.user = {
      id: userId,
      name: payload.name || payload.email || '',
      email: payload.email ?? '',
      role: payload.role as UserRole,
    };

    return true;
  }

  private userFromHeaders(request: RequestWithContext) {
    const rawId = this.headerValue(request.headers['x-user-id']);
    const rawRole = this.headerValue(request.headers['x-user-role']);
    if (!rawId || !rawRole || !isUserRole(rawRole)) {
      return null;
    }

    const id = Number(rawId);
    if (!Number.isInteger(id) || id <= 0) {
      return null;
    }

    const email = this.headerValue(request.headers['x-user-email']) ?? '';
    return {
      id,
      email,
      name: this.headerValue(request.headers['x-user-name']) || email,
      role: rawRole,
    };
  }

  private headerValue(
    value: string | string[] | undefined,
  ): string | undefined {
    if (Array.isArray(value)) {
      return value[0];
    }
    return value;
  }
}
