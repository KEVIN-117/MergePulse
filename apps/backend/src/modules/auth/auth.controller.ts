import { Body, Controller, Get, NotFoundException, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { GithubAuthUser } from './types/github-auth-user.interface';
import { User } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { Public } from 'src/common/decorators/public.decorator';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.interface';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService, private readonly configService: ConfigService) { }

  @Public()
  @Get('github/login')
  @UseGuards(AuthGuard('github'))
  githubLogin(): void {
    return;
  }

  @Public()
  @UseGuards(AuthGuard('github'))
  @Get('/github/callback')
  async githubCallback(@Req() req: Request & { user: GithubAuthUser }, @Res() res: Response): Promise<void> {
    const githubUser = req.user;
    const { accessToken, refreshToken, user: userResponse } = await this.authService.handleGithubCallback(githubUser);

    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    const redirectUrl = await this.authService.redirectUrl(accessToken, refreshToken, userResponse);
    res.redirect(redirectUrl);
  }

  @Get('github/install')
  installApp(@Res() res: Response) {
    const githubAppSlug = this.configService.getOrThrow<string>('GITHUB_APP_SLUG');
    const url = `https://github.com/apps/${githubAppSlug}/installations/new`;
    res.redirect(url);
  }


  /**
   * Setup URL de la GitHub App. Solo vincula la organización si GitHub
   * confirma que la instalación pertenece al usuario autenticado.
   */
  @Get('github/app-callback')
  async appInstallCallback(
    @Query('installation_id') installationId: string,
    @Query('setup_action') action: string,
    @Res() res: Response,
    @CurrentUser() user: AuthUser,
  ) {
    await this.authService.handleAppInstallation({ installationId, action, user });
    const frontendUrl = this.configService.getOrThrow<string>('FRONTEND_URL');
    res.redirect(`${frontendUrl}/dashboard?onboarding=complete`);
  }

  /**
   * Igual que app-callback pero responde JSON: pensado para que el frontend
   * reciba el installation_id de GitHub y lo envíe con su token Bearer
   * (una redirección del navegador desde GitHub no lleva esa cabecera).
   */
  @Post('github/installations')
  linkInstallation(
    @Body() body: { installationId?: string },
    @CurrentUser() user: AuthUser,
  ) {
    return this.authService.handleAppInstallation({
      installationId: body?.installationId ?? '',
      user,
    });
  }

  @Public()
  @Get('github/logout')
  githubLogout(): void {
    return;
  }

  @Public()
  @Get('github/refresh')
  githubRefresh(): void {
    return;
  }

  @Get('/user')
  async getUser(@CurrentUser() authUser: AuthUser): Promise<User> {
    const user = await this.authService.getUser(authUser.id);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }
}
