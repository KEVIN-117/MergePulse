import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { devOrgA } from '../../common/auth/test-users';

describe('AuthController', () => {
  let controller: AuthController;
  const authServiceMock = {
    handleGithubCallback: jest.fn(),
    redirectUrl: jest.fn(),
    handleAppInstallation: jest.fn(),
    getUser: jest.fn(),
  };
  const configServiceMock = { getOrThrow: jest.fn().mockReturnValue('http://front.test') };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authServiceMock },
        { provide: ConfigService, useValue: configServiceMock },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('app-callback verifies the installation for the authenticated user', async () => {
    const res = { redirect: jest.fn() } as any;
    await controller.appInstallCallback('42', 'install', res, devOrgA);

    expect(authServiceMock.handleAppInstallation).toHaveBeenCalledWith({
      installationId: '42',
      action: 'install',
      user: devOrgA,
    });
    expect(res.redirect).toHaveBeenCalledWith('http://front.test/dashboard?onboarding=complete');
  });

  it('/auth/user returns the authenticated user, looked up by id', async () => {
    authServiceMock.getUser.mockResolvedValue({ id: devOrgA.id });
    await expect(controller.getUser(devOrgA)).resolves.toEqual({ id: devOrgA.id });
    expect(authServiceMock.getUser).toHaveBeenCalledWith(devOrgA.id);
  });
});
