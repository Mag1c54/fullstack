import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';

export function requireUserId(request: Request): number {
  const header = request.headers['x-user-id'];
  const raw = Array.isArray(header) ? header[0] : header;
  const userId = Number(raw);
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new UnauthorizedException('Authentication is required');
  }
  return userId;
}

export function requireRole(request: Request, allowed: string[]): number {
  const userId = requireUserId(request);
  const header = request.headers['x-user-role'];
  const role = Array.isArray(header) ? header[0] : header;
  if (!role || !allowed.includes(role)) {
    throw new ForbiddenException('Insufficient permissions');
  }
  return userId;
}
