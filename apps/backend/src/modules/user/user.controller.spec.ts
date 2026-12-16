import { Test, TestingModule } from '@nestjs/testing';
import { UserController } from './user.controller';
import { UserService } from './user.service';
import { devOrgA } from '../../common/auth/test-users';

describe('UserController', () => {
  let controller: UserController;
  const userServiceMock = {
    findAllForUser: jest.fn(),
    findOneForUser: jest.fn(),
    updateForUser: jest.fn(),
    removeFromOrganization: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UserController],
      providers: [{ provide: UserService, useValue: userServiceMock }],
    }).compile();

    controller = module.get<UserController>(UserController);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should pass the authenticated user to every scoped call', async () => {
    await controller.findAll(devOrgA);
    await controller.findOne('101', devOrgA);
    expect(userServiceMock.findAllForUser).toHaveBeenCalledWith(devOrgA);
    expect(userServiceMock.findOneForUser).toHaveBeenCalledWith('101', devOrgA);
  });

  it('should not expose an open create endpoint', () => {
    expect((controller as any).create).toBeUndefined();
  });
});
