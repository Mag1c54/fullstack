import type { UserRole } from '../../users/user-role.enum.js';

export interface AuthenticatedUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
}
