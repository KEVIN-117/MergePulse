import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { RepositoriesService } from './repositories.service';
import { PrismaService } from '../../prisma/prisma.service';
import { adminOrgA, devOrgA, userWithoutOrg } from '../../common/auth/test-users';

describe('RepositoriesService', () => {
  let service: RepositoriesService;
  const prismaMock = {
    repository: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [RepositoriesService, { provide: PrismaService, useValue: prismaMock }],
    }).compile();

    service = module.get<RepositoriesService>(RepositoriesService);
    jest.clearAllMocks();
  });

  it('lists only repositories of the caller organization', async () => {
    await service.findAll(devOrgA);
    expect(prismaMock.repository.findMany).toHaveBeenCalledWith({ where: { organizationId: 'org-a' } });
  });

  it('rejects users without an organization', () => {
    expect(() => service.findAll(userWithoutOrg)).toThrow(ForbiddenException);
  });

  it('returns 404 for a repository of another organization', async () => {
    prismaMock.repository.findFirst.mockResolvedValue(null);
    await expect(service.findOne('repo-b', devOrgA)).rejects.toBeInstanceOf(NotFoundException);
    expect(prismaMock.repository.findFirst).toHaveBeenCalledWith({
      where: { id: 'repo-b', organizationId: 'org-a' },
    });
  });

  it('never moves a repository to another organization', async () => {
    prismaMock.repository.findFirst.mockResolvedValue({ id: 'repo-a' });
    await service.update(
      'repo-a',
      { description: 'nuevo', organizationId: 'org-b', githubRepoId: '999' },
      adminOrgA,
    );
    expect(prismaMock.repository.update).toHaveBeenCalledWith({
      where: { id: 'repo-a' },
      data: { description: 'nuevo' },
    });
  });

  it('does not delete a repository of another organization', async () => {
    prismaMock.repository.findFirst.mockResolvedValue(null);
    await expect(service.remove('repo-b', adminOrgA)).rejects.toBeInstanceOf(NotFoundException);
    expect(prismaMock.repository.delete).not.toHaveBeenCalled();
  });
});
