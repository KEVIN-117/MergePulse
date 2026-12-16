import { UserRole } from '@prisma/client';

/**
 * Usuario autenticado tal como lo ve un controlador (`req.user`).
 * Se carga desde la base de datos en cada petición (ver JwtStrategy),
 * así que el rol y la organización siempre están al día.
 */
export interface AuthUser {
  id: string;
  githubId: string;
  githubUsername: string;
  organizationId: string | null;
  role: UserRole;
}
