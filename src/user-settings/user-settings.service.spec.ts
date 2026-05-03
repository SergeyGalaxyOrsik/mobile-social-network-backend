import { Test, TestingModule } from '@nestjs/testing';
import { UserSettingsRepository } from './user-settings.repository';
import { UserSettingsService } from './user-settings.service';

describe('UserSettingsService', () => {
  let service: UserSettingsService;
  const repository = {
    loadPreferencesWithEnsure: jest.fn(),
    updatePreferences: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserSettingsService,
        { provide: UserSettingsRepository, useValue: repository },
      ],
    }).compile();

    service = module.get(UserSettingsService);
    jest.clearAllMocks();
  });

  it('getPreferencesForUser maps row to DTO', async () => {
    const updatedAt = new Date('2026-01-01T00:00:00.000Z');
    repository.loadPreferencesWithEnsure.mockResolvedValue({
      theme: 'system',
      language: 'en',
      timezone: 'UTC',
      profileVisibility: 'public',
      postsVisibility: 'followers',
      messagesAllowed: 'friends',
      cityId: null,
      userSettingsUpdatedAt: updatedAt,
      privacySettingsUpdatedAt: updatedAt,
    });
    const actual = await service.getPreferencesForUser('u1');
    expect(repository.loadPreferencesWithEnsure).toHaveBeenCalledWith('u1');
    expect(actual).toEqual({
      theme: 'system',
      language: 'en',
      timezone: 'UTC',
      profileVisibility: 'public',
      postsVisibility: 'followers',
      messagesAllowed: 'friends',
      cityId: null,
      userSettingsUpdatedAt: updatedAt.toISOString(),
      privacySettingsUpdatedAt: updatedAt.toISOString(),
    });
  });

  it('updatePreferencesForUser persists then returns fresh row', async () => {
    const updatedAt = new Date('2026-02-02T00:00:00.000Z');
    repository.updatePreferences.mockResolvedValue(undefined);
    repository.loadPreferencesWithEnsure.mockResolvedValue({
      theme: 'dark',
      language: 'ru',
      timezone: 'Europe/Moscow',
      profileVisibility: 'private',
      postsVisibility: 'private',
      messagesAllowed: 'nobody',
      cityId: '4',
      userSettingsUpdatedAt: updatedAt,
      privacySettingsUpdatedAt: updatedAt,
    });
    const patch = { theme: 'dark' as const, language: 'ru' };
    const actual = await service.updatePreferencesForUser('u1', patch);
    expect(repository.updatePreferences).toHaveBeenCalledWith('u1', patch);
    expect(repository.loadPreferencesWithEnsure).toHaveBeenCalledWith('u1');
    expect(actual.theme).toBe('dark');
    expect(actual.language).toBe('ru');
    expect(actual.cityId).toBe('4');
  });
});
