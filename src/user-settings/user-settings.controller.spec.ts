import { Test, TestingModule } from '@nestjs/testing';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UserSettingsController } from './user-settings.controller';
import { UserSettingsService } from './user-settings.service';

describe('UserSettingsController', () => {
  let controller: UserSettingsController;
  const userSettings = {
    getPreferencesForUser: jest.fn(),
    updatePreferencesForUser: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UserSettingsController],
      providers: [{ provide: UserSettingsService, useValue: userSettings }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get(UserSettingsController);
    jest.clearAllMocks();
  });

  it('adminTest returns ok', () => {
    expect(controller.adminTest()).toEqual({ ok: true });
  });

  it('getMine delegates to service', async () => {
    const dto = {
      theme: 'dark',
      language: 'en',
      timezone: 'UTC',
      profileVisibility: 'public',
      postsVisibility: 'public',
      messagesAllowed: 'everyone',
      cityId: null as string | null,
      userSettingsUpdatedAt: new Date(0).toISOString(),
      privacySettingsUpdatedAt: new Date(0).toISOString(),
    };
    userSettings.getPreferencesForUser.mockResolvedValue(dto);
    const result = await controller.getMine({
      userId: 'u1',
      email: 'a@b.com',
    });
    expect(userSettings.getPreferencesForUser).toHaveBeenCalledWith('u1');
    expect(result).toEqual(dto);
  });

  it('patchMine delegates to service', async () => {
    const body = { theme: 'light' as const };
    const dto = {
      theme: 'light',
      language: 'en',
      timezone: 'UTC',
      profileVisibility: 'public',
      postsVisibility: 'public',
      messagesAllowed: 'everyone',
      cityId: null as string | null,
      userSettingsUpdatedAt: new Date(1).toISOString(),
      privacySettingsUpdatedAt: new Date(1).toISOString(),
    };
    userSettings.updatePreferencesForUser.mockResolvedValue(dto);
    const result = await controller.patchMine(
      { userId: 'u1', email: 'a@b.com' },
      body,
    );
    expect(userSettings.updatePreferencesForUser).toHaveBeenCalledWith(
      'u1',
      body,
    );
    expect(result).toEqual(dto);
  });
});
