import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/auth/auth-user.interface';
import { requireOrganizationId } from '../../common/auth/tenant';

@Injectable()
export class UserService {
  constructor(private readonly prisma: PrismaService) { }

  // --- Uso interno (webhooks). No se exponen por HTTP. ---

  create(createUserDto: CreateUserDto) {
    return this.prisma.user.create({
      data: createUserDto,
    });
  }

  update(githubId: string, updateUserDto: UpdateUserDto) {
    return this.prisma.user.update({
      where: { githubId },
      data: updateUserDto,
    });
  }

  // --- API con alcance por organización ---

  findAllForUser(user: AuthUser) {
    if (!user.organizationId) {
      // Sin organización solo se ve a sí mismo.
      return this.prisma.user.findMany({ where: { id: user.id } });
    }
    return this.prisma.user.findMany({ where: { organizationId: user.organizationId } });
  }

  async findOneForUser(githubId: string, user: AuthUser) {
    const target = await this.prisma.user.findUnique({ where: { githubId } });
    if (!target || !this.canSee(target, user)) {
      throw new NotFoundException('Usuario no encontrado.');
    }
    return target;
  }

  /**
   * - Uno mismo: puede cambiar nombre visible, email y avatar.
   * - ADMIN de la organización: puede cambiar el rol de otros miembros.
   * Nunca se cambian por aquí githubId, githubUsername ni la organización.
   */
  async updateForUser(githubId: string, dto: UpdateUserDto, user: AuthUser) {
    const target = await this.prisma.user.findUnique({ where: { githubId } });
    if (!target || !this.canSee(target, user)) {
      throw new NotFoundException('Usuario no encontrado.');
    }

    const data: Prisma.UserUpdateInput = {};
    const isSelf = target.id === user.id;

    if (isSelf) {
      if (dto.displayName !== undefined) data.displayName = dto.displayName;
      if (dto.email !== undefined) data.email = dto.email;
      if (dto.avatarUrl !== undefined) data.avatarUrl = dto.avatarUrl;
    }

    if (dto.role !== undefined) {
      if (isSelf) {
        throw new ForbiddenException('No puedes cambiar tu propio rol.');
      }
      if (user.role !== UserRole.ADMIN) {
        throw new ForbiddenException('Solo un ADMIN puede cambiar roles.');
      }
      if (!Object.values(UserRole).includes(dto.role)) {
        throw new BadRequestException('Rol no válido.');
      }
      data.role = dto.role;
    }

    if (Object.keys(data).length === 0) {
      throw new ForbiddenException('No puedes cambiar esos campos.');
    }

    return this.prisma.user.update({ where: { id: target.id }, data });
  }

  async removeFromOrganization(githubId: string, user: AuthUser) {
    const organizationId = requireOrganizationId(user);
    const target = await this.prisma.user.findFirst({ where: { githubId, organizationId } });
    if (!target) {
      throw new NotFoundException('Usuario no encontrado.');
    }
    if (target.id === user.id) {
      throw new ForbiddenException('No puedes quitarte a ti mismo de la organización.');
    }
    return this.prisma.user.update({
      where: { id: target.id },
      data: { organizationId: null, role: UserRole.DEVELOPER },
    });
  }

  private canSee(target: { id: string; organizationId: string | null }, user: AuthUser): boolean {
    if (target.id === user.id) return true;
    return !!user.organizationId && target.organizationId === user.organizationId;
  }
}
