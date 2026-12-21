import type { UserRole } from '../enums/user-role.enum.js';

export interface AuthenticatedUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
}
