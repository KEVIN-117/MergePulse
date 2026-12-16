import { SetMetadata } from '@nestjs/common';
import { UserRole } from '@prisma/client';

export const ROLES_KEY = 'roles';

/** Exige que el usuario tenga uno de estos roles dentro de su organización. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
