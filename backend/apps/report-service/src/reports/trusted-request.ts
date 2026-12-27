import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import type { ReportIdentity } from './reports.service.js';

const ALLOWED_ROLES = new Set(['admin', 'manager', 'user']);

export function requireIdentity(request: Request): ReportIdentity {
  const idHeader = request.headers['x-user-id'];
  const rawId = Array.isArray(idHeader) ? idHeader[0] : idHeader;
  const userId = Number(rawId);
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new UnauthorizedException('Authentication is required');
  }
  const roleHeader = request.headers['x-user-role'];
  const role = Array.isArray(roleHeader) ? roleHeader[0] : roleHeader;
  const normalizedRole = (role ?? 'user').toLowerCase();
  if (!ALLOWED_ROLES.has(normalizedRole)) {
    throw new ForbiddenException('Reports are not available for this role');
  }
  if (normalizedRole === 'user') {
    throw new ForbiddenException('Reports are not available for this role');
  }
  return { userId, role: normalizedRole };
}
