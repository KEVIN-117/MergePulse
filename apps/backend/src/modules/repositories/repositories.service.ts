import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { UpdateRepositoryDto } from './dto/update-repository.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { Repository } from './entities/repository.entity';
import { AuthUser } from '../../common/auth/auth-user.interface';
import { requireOrganizationId } from '../../common/auth/tenant';

@Injectable()
export class RepositoriesService {

  constructor(private readonly prisma: PrismaService) { }

  findAll(user: AuthUser): Promise<Repository[]> {
    const organizationId = requireOrganizationId(user);
    return this.prisma.repository.findMany({ where: { organizationId } });
  }

  async findOne(id: string, user: AuthUser): Promise<Repository> {
    const organizationId = requireOrganizationId(user);
    const repository = await this.prisma.repository.findFirst({ where: { id, organizationId } });
    if (!repository) {
      throw new NotFoundException('Repositorio no encontrado.');
    }
    return repository;
  }

  /** Nunca cambia organizationId ni githubRepoId (vienen de GitHub). */
  async update(id: string, dto: UpdateRepositoryDto, user: AuthUser): Promise<Repository> {
    await this.findOne(id, user);

    const data: Prisma.RepositoryUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.url !== undefined) data.url = dto.url;
    if (dto.stars !== undefined) data.stars = dto.stars;
    if (dto.forks !== undefined) data.forks = dto.forks;
    if (dto.visibility !== undefined) data.visibility = dto.visibility;

    return this.prisma.repository.update({ where: { id }, data });
  }

  async remove(id: string, user: AuthUser): Promise<Repository> {
    await this.findOne(id, user);
    return this.prisma.repository.delete({ where: { id } });
  }
}
