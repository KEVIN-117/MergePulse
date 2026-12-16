import { ForbiddenException } from '@nestjs/common';
import { AuthUser } from './auth-user.interface';

/**
 * Devuelve la organización del usuario o corta la petición si todavía no
 * tiene una (no instaló la GitHub App ni fue añadido a ninguna).
 */
export function requireOrganizationId(user: AuthUser): string {
  if (!user?.organizationId) {
    throw new ForbiddenException('El usuario no pertenece a ninguna organización.');
  }
  return user.organizationId;
}
