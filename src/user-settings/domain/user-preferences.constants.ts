/** Allowed UI theme codes (aligned with `themes` seed in migrations). */
export const USER_THEME_VALUES = ['system', 'light', 'dark'] as const;
export type UserTheme = (typeof USER_THEME_VALUES)[number];

/** Supported language codes (aligned with `languages` seed; extend with migrations). */
export const USER_LANGUAGE_CODES = ['en', 'ru'] as const;
export type UserLanguageCode = (typeof USER_LANGUAGE_CODES)[number];

/** Aligns with posts.visibility domain. */
export const VISIBILITY_VALUES = ['public', 'private', 'followers'] as const;
export type VisibilitySetting = (typeof VISIBILITY_VALUES)[number];

/** Who may start / receive direct messages (product rule; enforced in app + DB CHECK). */
export const MESSAGES_ALLOWED_VALUES = [
  'everyone',
  'followers',
  'friends',
  'nobody',
] as const;
export type MessagesAllowed = (typeof MESSAGES_ALLOWED_VALUES)[number];
