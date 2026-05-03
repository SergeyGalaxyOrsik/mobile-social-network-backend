import { Test, TestingModule } from '@nestjs/testing';
import type { Request } from 'express';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

describe('AuthController', () => {
  let controller: AuthController;
  const auth = {
    register: jest.fn(),
    login: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
    getProfile: jest.fn(),
  };
  const mockReq = {
    headers: { 'user-agent': 'jest' },
    ip: '127.0.0.1',
    socket: { remoteAddress: '127.0.0.1' },
  } as unknown as Request;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: auth }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get(AuthController);
  });

  it('register delegates to AuthService', async () => {
    auth.register.mockResolvedValue({
      accessToken: 't',
      refreshToken: 'r',
      user: {},
    });
    const dto = {
      email: 'a@b.com',
      password: 'password12',
      username: 'u',
    };
    await expect(controller.register(dto, mockReq)).resolves.toEqual({
      accessToken: 't',
      refreshToken: 'r',
      user: {},
    });
    expect(auth.register).toHaveBeenCalledWith(dto, {
      clientIp: '127.0.0.1',
      userAgent: 'jest',
    });
  });

  it('login delegates to AuthService', async () => {
    auth.login.mockResolvedValue({
      accessToken: 't',
      refreshToken: 'r',
      user: {},
    });
    const dto = { email: 'a@b.com', password: 'x' };
    await expect(controller.login(dto, mockReq)).resolves.toEqual({
      accessToken: 't',
      refreshToken: 'r',
      user: {},
    });
    expect(auth.login).toHaveBeenCalledWith(dto, {
      clientIp: '127.0.0.1',
      userAgent: 'jest',
    });
  });

  it('refresh delegates to AuthService', async () => {
    auth.refresh.mockResolvedValue({
      accessToken: 't2',
      refreshToken: 'r2',
      user: {},
    });
    const dto = { refreshToken: 'a'.repeat(32) };
    await expect(controller.refresh(dto)).resolves.toEqual({
      accessToken: 't2',
      refreshToken: 'r2',
      user: {},
    });
    expect(auth.refresh).toHaveBeenCalledWith(dto);
  });

  it('logout delegates to AuthService', async () => {
    auth.logout.mockResolvedValue(undefined);
    const dto = { refreshToken: 'b'.repeat(32) };
    await expect(controller.logout(dto)).resolves.toBeUndefined();
    expect(auth.logout).toHaveBeenCalledWith(dto);
  });

  it('me delegates to AuthService.getProfile', async () => {
    auth.getProfile.mockResolvedValue({
      userId: 'u1',
      email: 'a@b.com',
      username: 'n',
      avatarUrl: null,
    });
    await expect(
      controller.me({ userId: 'u1', email: 'a@b.com' }),
    ).resolves.toMatchObject({ userId: 'u1' });
    expect(auth.getProfile).toHaveBeenCalledWith('u1');
  });
});
