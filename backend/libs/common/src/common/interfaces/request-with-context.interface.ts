import type { Request } from 'express';
import type { AuthenticatedUser } from './authenticated-user.interface.js';

export interface RequestWithContext extends Request {
  requestId: string;
  traceId?: string;
  user?: AuthenticatedUser;
}
