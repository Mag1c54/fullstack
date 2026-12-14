import { SetMetadata } from '@nestjs/common';
import { UserRole } from '../../users/user-role.enum.js';

export const ROLES_KEY = 'roles';

/** Restricts a route to one or more roles. The global roles guard enforces it. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
