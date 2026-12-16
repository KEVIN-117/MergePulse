import { Controller, Get, Body, Patch, Param, Delete } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { RepositoriesService } from './repositories.service';
import { UpdateRepositoryDto } from './dto/update-repository.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { AuthUser } from '../../common/auth/auth-user.interface';

/**
 * Solo repositorios de la organización del usuario. Los repositorios se crean
 * desde los webhooks de la GitHub App, no con un POST abierto.
 */
@Controller('repositories')
export class RepositoriesController {
  constructor(private readonly repositoriesService: RepositoriesService) { }

  @Get()
  findAll(@CurrentUser() user: AuthUser) {
    return this.repositoriesService.findAll(user);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.repositoriesService.findOne(id, user);
  }

  @Roles(UserRole.ADMIN)
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateRepositoryDto: UpdateRepositoryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.repositoriesService.update(id, updateRepositoryDto, user);
  }

  @Roles(UserRole.ADMIN)
  @Delete(':id')
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.repositoriesService.remove(id, user);
  }
}
