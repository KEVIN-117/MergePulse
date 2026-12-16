import { Controller, Get, Body, Patch, Param, Delete } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { UserService } from './user.service';
import { UpdateUserDto } from './dto/update-user.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { AuthUser } from '../../common/auth/auth-user.interface';

/**
 * Todas las rutas exigen sesión (guard global) y solo ven usuarios de la
 * organización del usuario autenticado. Los usuarios se crean desde el login
 * de GitHub y los webhooks, no con un POST abierto.
 */
@Controller('user')
export class UserController {
  constructor(private readonly userService: UserService) { }

  @Get()
  findAll(@CurrentUser() user: AuthUser) {
    return this.userService.findAllForUser(user);
  }

  /** :id es el githubId del usuario. */
  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.userService.findOneForUser(id, user);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateUserDto: UpdateUserDto, @CurrentUser() user: AuthUser) {
    return this.userService.updateForUser(id, updateUserDto, user);
  }

  /** Quita al usuario de la organización (no borra su cuenta). */
  @Roles(UserRole.ADMIN)
  @Delete(':id')
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.userService.removeFromOrganization(id, user);
  }
}
