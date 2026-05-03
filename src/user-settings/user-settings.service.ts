import { Injectable } from '@nestjs/common';
import type { UserPreferencesRow } from './domain/user-preferences.types';
import type { UpdateUserPreferencesDto } from './dto/update-user-preferences.dto';
import type { UserPreferencesResponseDto } from './dto/user-preferences-response.dto';
import { UserSettingsRepository } from './user-settings.repository';

/**
 * Application service for current-user preferences (UI + privacy).
 * Maps domain/persistence models to API DTOs; no HTTP concerns.
 */
@Injectable()
export class UserSettingsService {
  constructor(private readonly repository: UserSettingsRepository) {}

  async getPreferencesForUser(userId: string): Promise<UserPreferencesResponseDto> {
    const row = await this.repository.loadPreferencesWithEnsure(userId);
    return this.toResponseDto(row);
  }

  async updatePreferencesForUser(
    userId: string,
    patch: UpdateUserPreferencesDto,
  ): Promise<UserPreferencesResponseDto> {
    await this.repository.updatePreferences(userId, patch);
    const row = await this.repository.loadPreferencesWithEnsure(userId);
    return this.toResponseDto(row);
  }

  private toResponseDto(row: UserPreferencesRow): UserPreferencesResponseDto {
    return {
      theme: row.theme,
      language: row.language,
      timezone: row.timezone,
      profileVisibility: row.profileVisibility,
      postsVisibility: row.postsVisibility,
      messagesAllowed: row.messagesAllowed,
      cityId: row.cityId,
      userSettingsUpdatedAt: row.userSettingsUpdatedAt.toISOString(),
      privacySettingsUpdatedAt: row.privacySettingsUpdatedAt.toISOString(),
    };
  }
}
