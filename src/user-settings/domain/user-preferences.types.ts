import type { MessagesAllowed, UserTheme, VisibilitySetting } from './user-preferences.constants';

/** Persistence shape for joined user + privacy settings (repository read model). */
export type UserPreferencesRow = {
  readonly theme: UserTheme;
  readonly language: string;
  readonly timezone: string;
  readonly profileVisibility: VisibilitySetting;
  readonly postsVisibility: VisibilitySetting;
  readonly messagesAllowed: MessagesAllowed;
  /** Bigint city id from `profiles.city_id`, string for JSON safety. */
  readonly cityId: string | null;
  readonly userSettingsUpdatedAt: Date;
  readonly privacySettingsUpdatedAt: Date;
};
