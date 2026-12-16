import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { UserService } from './user.service';
import { PrismaService } from '../../prisma/prisma.service';
import { adminOrgA, devOrgA, userWithoutOrg } from '../../common/auth/test-users';

describe('UserService', () => {
  let service: UserService;
  const prismaMock = {
    user: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
    },
  };

  const otherOrgUser = { id: 'user-b', githubId: '200', organizationId: 'org-b' };
  const devRow = { id: devOrgA.id, githubId: devOrgA.githubId, organizationId: 'org-a' };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [UserService, { provide: PrismaService, useValue: prismaMock }],
    }).compile();

    service = module.get<UserService>(UserService);
    jest.clearAllMocks();
  });

  it('lists only users of the caller organization', async () => {
    await service.findAllForUser(devOrgA);
    expect(prismaMock.user.findMany).toHaveBeenCalledWith({ where: { organizationId: 'org-a' } });
  });

  it('lists only the caller when they have no organization', async () => {
    await service.findAllForUser(userWithoutOrg);
    expect(prismaMock.user.findMany).toHaveBeenCalledWith({ where: { id: userWithoutOrg.id } });
  });

  it('hides users of another organization', async () => {
    prismaMock.user.findUnique.mockResolvedValue(otherOrgUser);
    await expect(service.findOneForUser('200', devOrgA)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('does not let a user change their own role', async () => {
    prismaMock.user.findUnique.mockResolvedValue(devRow);
    await expect(
      service.updateForUser(devOrgA.githubId, { role: 'ADMIN' }, devOrgA),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('does not let a developer change someone else role', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: 'x', githubId: '102', organizationId: 'org-a' });
    await expect(
      service.updateForUser('102', { role: 'ADMIN' }, devOrgA),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets an admin change the role of a member of the same organization', async () => {
    prismaMock.user.findUnique.mockResolvedValue(devRow);
    await service.updateForUser(devOrgA.githubId, { role: 'ADMIN' }, adminOrgA);
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: devOrgA.id },
      data: { role: 'ADMIN' },
    });
  });

  it('ignores organizationId in a profile update', async () => {
    prismaMock.user.findUnique.mockResolvedValue(devRow);
    await service.updateForUser(
      devOrgA.githubId,
      { displayName: 'Dev', organizationId: 'org-b' },
      devOrgA,
    );
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: devOrgA.id },
      data: { displayName: 'Dev' },
    });
  });

  it('removes a member from the organization without deleting the account', async () => {
    prismaMock.user.findFirst.mockResolvedValue(devRow);
    await service.removeFromOrganization(devOrgA.githubId, adminOrgA);
    expect(prismaMock.user.findFirst).toHaveBeenCalledWith({
      where: { githubId: devOrgA.githubId, organizationId: 'org-a' },
    });
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: devOrgA.id },
      data: { organizationId: null, role: 'DEVELOPER' },
    });
  });
});
