import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Organization, User, UserRole } from '@prisma/client';
import { AuthUser } from '../../common/auth/auth-user.interface';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthResponse } from './types/auth-response.interface';
import { GithubAuthUser } from './types/github-auth-user.interface';
import { GithubInstallation, GithubInstallationsResponse } from './types/github-installation.interface';
import { SessionJwtPayload } from './types/session-jwt-payload.interface';

@Injectable()
export class AuthService {
  private readonly githubApiUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {
    this.getGithubAppPrivateKey();
    this.githubApiUrl = this.configService.get<string>('GITHUB_API_URL') as string;
  }

  async handleGithubCallback(githubUser: GithubAuthUser): Promise<AuthResponse> {
    // /user/installations con el token del usuario solo devuelve instalaciones
    // de esta app a las que el usuario tiene acceso en GitHub.
    const installations = await this.fetchUserInstallations(githubUser.accessToken);

    let membership: { organizationId: string; role: UserRole } | null = null;

    if (installations.length > 0) {
      const ownInstallation = installations.find(
        (currInstallation) =>
          currInstallation.account?.login?.toLowerCase() === githubUser.username.toLowerCase(),
      );
      const targetInstallation = ownInstallation ?? installations[0];

      // El rol sale de GitHub (dueño de la cuenta o admin de la org), nunca se
      // da ADMIN por el solo hecho de tener acceso a la instalación.
      const role = await this.resolveInstallationRole(targetInstallation, {
        githubId: githubUser.githubId,
        githubUsername: githubUser.username,
      });

      if (role) {
        const organization = await this.upsertOrganizationFromInstallation(targetInstallation);
        membership = { organizationId: organization.id, role };
      }
    }

    const user = await this.upsertUser(githubUser, membership);
    const { accessToken, refreshToken, user: userResponse } = await this.issueTokens(user);

    return {
      accessToken,
      refreshToken,
      user: userResponse,
    };
  }

  async redirectUrl(accessToken: string, refreshToken: string, user: {
    id: string;
    githubUsername: string;
    organizationId?: string;
    role: UserRole;
  }) {
    const existingUser = await this.prisma.user.findFirst({
      where: { id: user.id },
    });
    const frontendUrl = this.configService.getOrThrow<string>('FRONTEND_URL');
    const destination = existingUser?.organizationId ? `${frontendUrl}/dashboard?access_token=${accessToken}` : `${frontendUrl}/onboarding`;
    return destination;
  }

  async getUser(userId: string): Promise<User | null> {
    // findUnique: con findFirst y un id undefined Prisma devolvía el primer usuario.
    return await this.prisma.user.findUnique({
      where: { id: userId },
    });
  }

  private async fetchUserInstallations(
    accessToken: string,
  ): Promise<GithubInstallation[]> {
    let response: Response;
    try {
      response = await fetch(`${this.githubApiUrl}/user/installations`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'MergePulse-Backend',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      });
    } catch {
      throw new BadGatewayException('Unable to reach GitHub API.');
    }

    if (!response.ok) {
      throw new UnauthorizedException(
        `GitHub OAuth token could not fetch installations (status ${response.status}).`,
      );
    }

    const data = (await response.json()) as GithubInstallationsResponse;

    return data.installations ?? [];
  }

  /**
   * Lee la instalación con el JWT de la app. GitHub responde 404 si el id no
   * existe o es de otra app, así que esto ya descarta ids inventados.
   */
  async getInstallationInfo(installationId: string): Promise<GithubInstallation> {
    const response = await this.githubFetch(`/app/installations/${installationId}`, {
      headers: { Authorization: `Bearer ${this.generateAppJwt()}` },
    });

    if (response.status === 404) {
      throw new ForbiddenException('La instalación no existe o no es de esta GitHub App.');
    }
    if (!response.ok) {
      throw new BadGatewayException(`GitHub respondió ${response.status} al leer la instalación.`);
    }

    return (await response.json()) as GithubInstallation;
  }

  /**
   * Vincula al usuario con la organización de una instalación de la GitHub App
   * solo si GitHub confirma que la instalación es suya:
   * - instalación en una cuenta personal: la cuenta debe ser la del usuario;
   * - instalación en una organización: el usuario debe ser miembro activo
   *   (admin de la org => ADMIN, miembro => DEVELOPER).
   */
  async handleAppInstallation(dto: {
    installationId: string;
    action?: string;
    user: AuthUser;
  }): Promise<{ organizationId: string; role: UserRole }> {
    const installationId = String(dto.installationId ?? '').trim();
    if (!/^\d+$/.test(installationId)) {
      throw new BadRequestException('installation_id no es válido.');
    }

    const installation = await this.getInstallationInfo(installationId);
    const role = await this.resolveInstallationRole(installation, dto.user);

    if (!role) {
      throw new ForbiddenException(
        'Tu cuenta de GitHub no tiene acceso a esta instalación de la GitHub App.',
      );
    }

    const org = await this.upsertOrganizationFromInstallation(installation);

    await this.prisma.user.update({
      where: { id: dto.user.id },
      data: { organizationId: org.id, role },
    });

    return { organizationId: org.id, role };
  }

  /**
   * Devuelve el rol que el usuario debe tener en la organización de la
   * instalación, o null si GitHub no lo reconoce como dueño ni miembro.
   */
  async resolveInstallationRole(
    installation: GithubInstallation,
    user: { githubId: string; githubUsername: string },
  ): Promise<UserRole | null> {
    const account = installation.account;
    if (!account?.login) {
      return null;
    }

    if (account.type === 'Organization') {
      return this.fetchOrgMembershipRole(String(installation.id), account.login, user.githubUsername);
    }

    // Cuenta personal: comparamos por id numérico de GitHub (no cambia al
    // renombrar la cuenta); si GitHub no lo envía, por login.
    if (account.id !== undefined && account.id !== null) {
      return String(account.id) === String(user.githubId) ? UserRole.ADMIN : null;
    }
    return account.login.toLowerCase() === user.githubUsername.toLowerCase()
      ? UserRole.ADMIN
      : null;
  }

  /**
   * GET /orgs/{org}/memberships/{username} con un token de la instalación.
   * Necesita el permiso de organización "Members: Read-only" en la GitHub App.
   */
  private async fetchOrgMembershipRole(
    installationId: string,
    orgLogin: string,
    githubUsername: string,
  ): Promise<UserRole | null> {
    const installationToken = await this.createInstallationToken(installationId);

    const response = await this.githubFetch(
      `/orgs/${encodeURIComponent(orgLogin)}/memberships/${encodeURIComponent(githubUsername)}`,
      { headers: { Authorization: `Bearer ${installationToken}` } },
    );

    if (response.status === 404) {
      return null;
    }
    if (response.status === 403) {
      throw new ForbiddenException(
        'La GitHub App necesita el permiso de organización "Members: Read-only" para verificar miembros.',
      );
    }
    if (!response.ok) {
      throw new BadGatewayException(`GitHub respondió ${response.status} al verificar la membresía.`);
    }

    const membership = (await response.json()) as { state?: string; role?: string };
    if (membership.state !== 'active') {
      return null;
    }
    return membership.role === 'admin' ? UserRole.ADMIN : UserRole.DEVELOPER;
  }

  private async createInstallationToken(installationId: string): Promise<string> {
    const response = await this.githubFetch(`/app/installations/${installationId}/access_tokens`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.generateAppJwt()}` },
    });

    if (!response.ok) {
      throw new BadGatewayException(
        `GitHub respondió ${response.status} al crear el token de la instalación.`,
      );
    }

    const data = (await response.json()) as { token?: string };
    if (!data.token) {
      throw new BadGatewayException('GitHub no devolvió un token de instalación.');
    }
    return data.token;
  }

  private async githubFetch(path: string, init: RequestInit = {}): Promise<Response> {
    try {
      return await fetch(`${this.githubApiUrl}${path}`, {
        ...init,
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'MergePulse-Backend',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(init.headers ?? {}),
        },
      });
    } catch {
      throw new BadGatewayException('Unable to reach GitHub API.');
    }
  }

  private async upsertOrganizationFromInstallation(
    installation: GithubInstallation,
  ): Promise<Organization> {
    const installationId = String(installation.id);
    const accountLogin = installation.account?.login?.trim() || `org-${installationId}`;

    const normalizedSlug = `${this.toSlug(accountLogin)}-${installationId}`.toLowerCase();

    return this.prisma.organization.upsert({
      where: { githubInstallationId: installationId },
      create: {
        name: accountLogin,
        slug: normalizedSlug,
        githubInstallationId: installationId,
      },
      update: {
        name: accountLogin,
        slug: normalizedSlug,
        updatedAt: new Date(),
      },
    });
  }

  private async upsertUser(
    githubUser: GithubAuthUser,
    membership: { organizationId: string; role: UserRole } | null,
  ): Promise<User> {
    return this.prisma.user.upsert({
      where: { githubUsername: githubUser.username },
      create: {
        githubId: githubUser.githubId,
        githubUsername: githubUser.username,
        displayName: githubUser.displayName,
        email: githubUser.email,
        avatarUrl: githubUser.avatar,
        lastLoginAt: new Date(),
        organizationId: membership?.organizationId ?? null,
        role: membership?.role ?? UserRole.DEVELOPER,
      },
      update: {
        githubUsername: githubUser.username,
        displayName: githubUser.displayName,
        avatarUrl: githubUser.avatar,
        email: githubUser.email,
        lastLoginAt: new Date(),
        ...(membership && { organizationId: membership.organizationId, role: membership.role }),
      },
    });
  }

  private signSessionJwt(payload: SessionJwtPayload): Promise<string> {
    return this.jwtService.signAsync(payload, {
      expiresIn: '1d',
      secret: this.configService.getOrThrow<string>('JWT_SECRET'),
    });
  }

  private refreshToken(payload: SessionJwtPayload): Promise<string> {
    return this.jwtService.signAsync(payload, {
      expiresIn: '7d',
      secret: this.configService.getOrThrow<string>('REFRESH_TOKEN_SECRET'),
    });
  }

  private async issueTokens(user: User): Promise<AuthResponse> {
    const payload: SessionJwtPayload = {
      userId: user.id,
      githubUsername: user.githubUsername,
      orgId: user.organizationId || "",
      role: user.role,
    };

    const accessToken = await this.signSessionJwt(payload);
    const refreshToken = await this.refreshToken(payload);

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        githubUsername: user.githubUsername,
        organizationId: user.organizationId || "",
        role: user.role,
      },
    };
  }

  private toSlug(value: string): string {
    return (
      value
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'org'
    );
  }

  getGithubAppPrivateKey(): string {
    const privateKey =
      this.configService.get<string>('GITHUB_APP_PRIVATE_KEY');

    if (!privateKey) {
      throw new UnauthorizedException(
        'Missing GITHUB_APP_PRIVATE_KEY environment variable.',
      );
    }

    return privateKey;
  }

  generateAppJwt(): string {
    const now = Math.floor(Date.now() / 1000);
    const payload = {
      iat: now - 60,
      exp: now + 600,
      iss: this.configService.getOrThrow('GITHUB_APP_ID')
    };
    const privateKey = this.getGithubAppPrivateKey().replace(/\\n/g, '\n');

    return this.jwtService.sign(payload, { algorithm: 'RS256', privateKey });
  }
}
