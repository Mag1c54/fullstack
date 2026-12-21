import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { RequestWithContext } from '../interfaces/request-with-context.interface.js';
import type { AuthenticatedUser } from '../interfaces/authenticated-user.interface.js';

/** Returns the authenticated user attached to the request by JwtAuthGuard. */
export const CurrentUser = createParamDecorator(
  (data: keyof AuthenticatedUser | undefined, context: ExecutionContext): unknown => {
    const request = context.switchToHttp().getRequest<RequestWithContext>();
    return data ? request.user?.[data] : request.user;
  },
);
