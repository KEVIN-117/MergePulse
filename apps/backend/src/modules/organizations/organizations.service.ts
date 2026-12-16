import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/auth/auth-user.interface';

@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) { }

  findAllForUser(user: AuthUser) {
    if (!user.organizationId) {
      return Promise.resolve([]);
    }
    return this.prisma.organization.findMany({ where: { id: user.organizationId } });
  }

  async findOneForUser(id: string, user: AuthUser) {
    this.assertOwnOrganization(id, user);
    const organization = await this.prisma.organization.findUnique({ where: { id } });
    if (!organization) {
      throw new NotFoundException('Organización no encontrada.');
    }
    return organization;
  }

  /** Solo el nombre es editable; slug e installation id vienen de GitHub. */
  updateForUser(id: string, dto: UpdateOrganizationDto, user: AuthUser) {
    this.assertOwnOrganization(id, user);
    if (typeof dto?.name !== 'string' || dto.name.trim().length < 3) {
      throw new BadRequestException('Solo se puede cambiar el nombre (mínimo 3 caracteres).');
    }
    return this.prisma.organization.update({ where: { id }, data: { name: dto.name.trim() } });
  }

  removeForUser(id: string, user: AuthUser) {
    this.assertOwnOrganization(id, user);
    return this.prisma.organization.delete({ where: { id } });
  }

  /** 404 (no 403) para no revelar si existe otra organización con ese id. */
  private assertOwnOrganization(id: string, user: AuthUser) {
    if (!user.organizationId || user.organizationId !== id) {
      throw new NotFoundException('Organización no encontrada.');
    }
  }
}
