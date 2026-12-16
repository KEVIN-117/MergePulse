import { AuthUser } from './auth-user.interface';

/** Usuarios de prueba compartidos por los specs. */
export const adminOrgA: AuthUser = {
  id: 'user-admin-a',
  githubId: '100',
  githubUsername: 'admin-a',
  organizationId: 'org-a',
  role: 'ADMIN',
};

export const devOrgA: AuthUser = {
  id: 'user-dev-a',
  githubId: '101',
  githubUsername: 'dev-a',
  organizationId: 'org-a',
  role: 'DEVELOPER',
};

export const userWithoutOrg: AuthUser = {
  id: 'user-no-org',
  githubId: '300',
  githubUsername: 'lonely',
  organizationId: null,
  role: 'DEVELOPER',
};
