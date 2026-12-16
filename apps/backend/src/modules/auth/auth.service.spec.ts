import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/auth/auth-user.interface';

const API = 'https://api.github.test';

type FakeResponse = { status: number; body?: unknown };

/** fetch falso: responde según "MÉTODO ruta". */
function mockGithub(routes: Record<string, FakeResponse>) {
  (global as any).fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url.replace(API, '')}`;
    const route = routes[key];
    if (!route) {
      throw new Error(`Unexpected GitHub call: ${key}`);
    }
    return {
      ok: route.status >= 200 && route.status < 300,
      status: route.status,
      json: async () => route.body,
    };
  });
}

const octocat: AuthUser = {
  id: 'user-id',
  githubId: '1',
  githubUsername: 'octocat',
  organizationId: null,
  role: 'DEVELOPER',
};

describe('AuthService', () => {
  let service: AuthService;
  const prismaMock = {
    organization: { upsert: jest.fn() },
    user: { upsert: jest.fn(), update: jest.fn() },
  };
  const jwtServiceMock = { signAsync: jest.fn(), sign: jest.fn() };
  const configServiceMock = {
    get: jest.fn((key: string) => {
      if (key === 'GITHUB_APP_PRIVATE_KEY') return 'private-key';
      if (key === 'GITHUB_API_URL') return API;
      return undefined;
    }),
    getOrThrow: jest.fn((key: string) => `${key}-value`),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: JwtService, useValue: jwtServiceMock },
        { provide: ConfigService, useValue: configServiceMock },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    jest.spyOn(service, 'generateAppJwt').mockReturnValue('app-jwt');
    prismaMock.organization.upsert.mockResolvedValue({ id: 'org-id' });
    prismaMock.user.upsert.mockImplementation(async (args: any) => ({
      id: 'user-id',
      githubUsername: 'octocat',
      organizationId: args.create.organizationId,
      role: args.create.role,
    }));
    jwtServiceMock.signAsync.mockResolvedValue('jwt-token');
  });

  /* ---------------------------------------------------------------- */
  /* Callback de instalación (setup URL de la GitHub App)              */
  /* ---------------------------------------------------------------- */

  describe('handleAppInstallation', () => {
    it('links a personal installation only for its owner, as ADMIN', async () => {
      mockGithub({
        'GET /app/installations/42': {
          status: 200,
          body: { id: 42, account: { id: 1, login: 'octocat', type: 'User' } },
        },
      });

      const result = await service.handleAppInstallation({ installationId: '42', user: octocat });

      expect(result).toEqual({ organizationId: 'org-id', role: 'ADMIN' });
      expect(prismaMock.user.update).toHaveBeenCalledWith({
        where: { id: 'user-id' },
        data: { organizationId: 'org-id', role: 'ADMIN' },
      });
    });

    it('rejects a personal installation of someone else', async () => {
      mockGithub({
        'GET /app/installations/42': {
          status: 200,
          body: { id: 42, account: { id: 999, login: 'victim', type: 'User' } },
        },
      });

      await expect(
        service.handleAppInstallation({ installationId: '42', user: octocat }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prismaMock.organization.upsert).not.toHaveBeenCalled();
      expect(prismaMock.user.update).not.toHaveBeenCalled();
    });

    it('rejects an installation id that GitHub does not know for this app', async () => {
      mockGithub({ 'GET /app/installations/7': { status: 404 } });

      await expect(
        service.handleAppInstallation({ installationId: '7', user: octocat }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prismaMock.user.update).not.toHaveBeenCalled();
    });

    it('rejects a malformed installation id without calling GitHub', async () => {
      mockGithub({});
      await expect(
        service.handleAppInstallation({ installationId: '42/../../user', user: octocat }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect((global as any).fetch).not.toHaveBeenCalled();
    });

    const orgInstallation = {
      'GET /app/installations/50': {
        status: 200,
        body: { id: 50, account: { id: 77, login: 'acme', type: 'Organization' } },
      },
      'POST /app/installations/50/access_tokens': { status: 201, body: { token: 'ghs_x' } },
    };

    it('gives ADMIN to an active admin of the GitHub organization', async () => {
      mockGithub({
        ...orgInstallation,
        'GET /orgs/acme/memberships/octocat': { status: 200, body: { state: 'active', role: 'admin' } },
      });

      const result = await service.handleAppInstallation({ installationId: '50', user: octocat });
      expect(result.role).toBe('ADMIN');
    });

    it('gives DEVELOPER to a plain member of the GitHub organization', async () => {
      mockGithub({
        ...orgInstallation,
        'GET /orgs/acme/memberships/octocat': { status: 200, body: { state: 'active', role: 'member' } },
      });

      const result = await service.handleAppInstallation({ installationId: '50', user: octocat });
      expect(result.role).toBe('DEVELOPER');
    });

    it('rejects someone who is not a member of the GitHub organization', async () => {
      mockGithub({
        ...orgInstallation,
        'GET /orgs/acme/memberships/octocat': { status: 404 },
      });

      await expect(
        service.handleAppInstallation({ installationId: '50', user: octocat }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prismaMock.user.update).not.toHaveBeenCalled();
    });

    it('rejects a pending (not yet accepted) invitation', async () => {
      mockGithub({
        ...orgInstallation,
        'GET /orgs/acme/memberships/octocat': { status: 200, body: { state: 'pending', role: 'admin' } },
      });

      await expect(
        service.handleAppInstallation({ installationId: '50', user: octocat }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  /* ---------------------------------------------------------------- */
  /* Login con GitHub                                                  */
  /* ---------------------------------------------------------------- */

  describe('handleGithubCallback', () => {
    const githubUser = {
      githubId: '1',
      username: 'octocat',
      accessToken: 'gho_abc',
      email: null,
      avatar: null,
    };

    it('makes the owner of a personal installation ADMIN', async () => {
      mockGithub({
        'GET /user/installations': {
          status: 200,
          body: { installations: [{ id: 99, account: { id: 1, login: 'octocat', type: 'User' } }] },
        },
      });

      const result = await service.handleGithubCallback(githubUser);

      expect(prismaMock.user.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ organizationId: 'org-id', role: 'ADMIN' }),
        }),
      );
      expect(result.accessToken).toBe('jwt-token');
    });

    it('does not make a plain org member ADMIN (it used to)', async () => {
      mockGithub({
        'GET /user/installations': {
          status: 200,
          body: { installations: [{ id: 50, account: { id: 77, login: 'acme', type: 'Organization' } }] },
        },
        'POST /app/installations/50/access_tokens': { status: 201, body: { token: 'ghs_x' } },
        'GET /orgs/acme/memberships/octocat': { status: 200, body: { state: 'active', role: 'member' } },
      });

      await service.handleGithubCallback(githubUser);

      expect(prismaMock.user.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ organizationId: 'org-id', role: 'DEVELOPER' }),
          update: expect.objectContaining({ organizationId: 'org-id', role: 'DEVELOPER' }),
        }),
      );
    });

    it('logs in without an organization when there are no installations', async () => {
      mockGithub({ 'GET /user/installations': { status: 200, body: { installations: [] } } });

      await service.handleGithubCallback(githubUser);

      expect(prismaMock.organization.upsert).not.toHaveBeenCalled();
      expect(prismaMock.user.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ organizationId: null, role: 'DEVELOPER' }),
        }),
      );
    });

    it('throws UnauthorizedException when GitHub rejects the token', async () => {
      mockGithub({ 'GET /user/installations': { status: 401 } });

      await expect(service.handleGithubCallback(githubUser)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });
});
