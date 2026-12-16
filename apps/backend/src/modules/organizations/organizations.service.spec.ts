import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { OrganizationsService } from './organizations.service';
import { PrismaService } from '../../prisma/prisma.service';
import { adminOrgA, devOrgA, userWithoutOrg } from '../../common/auth/test-users';

describe('OrganizationsService', () => {
  let service: OrganizationsService;

  const prismaMock = {
    organization: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [OrganizationsService, { provide: PrismaService, useValue: prismaMock }],
    }).compile();

    service = module.get<OrganizationsService>(OrganizationsService);
    jest.clearAllMocks();
  });

  it('lists only the caller organization', async () => {
    await service.findAllForUser(devOrgA);
    expect(prismaMock.organization.findMany).toHaveBeenCalledWith({ where: { id: 'org-a' } });
  });

  it('returns an empty list when the caller has no organization', async () => {
    await expect(service.findAllForUser(userWithoutOrg)).resolves.toEqual([]);
    expect(prismaMock.organization.findMany).not.toHaveBeenCalled();
  });

  it('returns 404 for another organization', async () => {
    await expect(service.findOneForUser('org-b', devOrgA)).rejects.toBeInstanceOf(NotFoundException);
    expect(prismaMock.organization.findUnique).not.toHaveBeenCalled();
  });

  it('only updates the name', async () => {
    await service.updateForUser(
      'org-a',
      { name: 'Nuevo nombre', githubInstallationId: '999', slug: 'otro' },
      adminOrgA,
    );
    expect(prismaMock.organization.update).toHaveBeenCalledWith({
      where: { id: 'org-a' },
      data: { name: 'Nuevo nombre' },
    });
  });

  it('rejects an update without a valid name', () => {
    expect(() => service.updateForUser('org-a', { githubInstallationId: '999' }, adminOrgA)).toThrow(
      BadRequestException,
    );
  });

  it('does not delete another organization', () => {
    expect(() => service.removeForUser('org-b', adminOrgA)).toThrow(NotFoundException);
    expect(prismaMock.organization.delete).not.toHaveBeenCalled();
  });
});
