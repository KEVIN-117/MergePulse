import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';
import { JwtStrategy } from '../../modules/auth/strategies/jwt.strategy';
import { PrismaService } from '../../prisma/prisma.service';
import { OrganizationsController } from '../../modules/organizations/organizations.controller';
import { OrganizationsService } from '../../modules/organizations/organizations.service';
import { AppController } from '../../app.controller';
import { AppService } from '../../app.service';

/**
 * Prueba de punta a punta del cableado: guard global + JwtStrategy + roles,
 * con Prisma simulado.
 */
describe('Global auth wiring', () => {
  let app: INestApplication;
  let jwt: JwtService;
  const SECRET = 'test-secret';

  const users: Record<string, any> = {
    admin: { id: 'admin', githubId: '1', githubUsername: 'a', organizationId: 'org-a', role: 'ADMIN' },
    dev: { id: 'dev', githubId: '2', githubUsername: 'd', organizationId: 'org-a', role: 'DEVELOPER' },
  };

  const prismaMock = {
    user: { findUnique: jest.fn(async ({ where }: any) => users[where.id] ?? null) },
    organization: {
      findMany: jest.fn().mockResolvedValue([{ id: 'org-a' }]),
      findUnique: jest.fn().mockResolvedValue({ id: 'org-a' }),
      update: jest.fn().mockResolvedValue({ id: 'org-a', name: 'Nuevo' }),
      delete: jest.fn(),
    },
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule, JwtModule.register({ secret: SECRET })],
      controllers: [AppController, OrganizationsController],
      providers: [
        AppService,
        OrganizationsService,
        JwtStrategy,
        { provide: PrismaService, useValue: prismaMock },
        { provide: ConfigService, useValue: { getOrThrow: () => SECRET, get: () => SECRET } },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
    jwt = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  const tokenFor = (userId: string) => jwt.sign({ userId, role: 'ADMIN', githubUsername: 'x' });

  it('keeps @Public() routes open', async () => {
    await request(app.getHttpServer()).get('/').expect(200);
  });

  it('rejects requests without a token', async () => {
    await request(app.getHttpServer()).get('/organizations').expect(401);
  });

  it('rejects a token signed with another secret', async () => {
    const forged = new JwtService({ secret: 'other' }).sign({ userId: 'admin' });
    await request(app.getHttpServer())
      .get('/organizations')
      .set('Authorization', `Bearer ${forged}`)
      .expect(401);
  });

  it('rejects a valid token for a user that no longer exists', async () => {
    await request(app.getHttpServer())
      .get('/organizations')
      .set('Authorization', `Bearer ${tokenFor('ghost')}`)
      .expect(401);
  });

  it('accepts a valid token', async () => {
    await request(app.getHttpServer())
      .get('/organizations')
      .set('Authorization', `Bearer ${tokenFor('dev')}`)
      .expect(200);
  });

  it('uses the role from the database, not the one written in the token', async () => {
    // El token dice ADMIN pero en la base de datos "dev" es DEVELOPER.
    await request(app.getHttpServer())
      .patch('/organizations/org-a')
      .send({ name: 'Nuevo' })
      .set('Authorization', `Bearer ${tokenFor('dev')}`)
      .expect(403);
  });

  it('lets an ADMIN update their own organization', async () => {
    await request(app.getHttpServer())
      .patch('/organizations/org-a')
      .send({ name: 'Nuevo' })
      .set('Authorization', `Bearer ${tokenFor('admin')}`)
      .expect(200);
  });

  it('has no open POST /organizations anymore', async () => {
    await request(app.getHttpServer())
      .post('/organizations')
      .send({ name: 'x', slug: 'x', githubInstallationId: '1' })
      .set('Authorization', `Bearer ${tokenFor('admin')}`)
      .expect(404);
  });
});
