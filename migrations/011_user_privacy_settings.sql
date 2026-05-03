-- Настройки UI и приватности (DATABASE.md §1.1): 1:1 с users, 3НФ, значения по умолчанию в БД

CREATE TABLE IF NOT EXISTS user_settings (
  user_id UUID PRIMARY KEY REFERENCES users (user_id) ON DELETE CASCADE,
  theme VARCHAR(32) NOT NULL DEFAULT 'system',
  language VARCHAR(32) NOT NULL DEFAULT 'en',
  timezone VARCHAR(128) NOT NULL DEFAULT 'UTC',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_user_settings_theme CHECK (theme IN ('system', 'light', 'dark'))
);

CREATE TABLE IF NOT EXISTS privacy_settings (
  user_id UUID PRIMARY KEY REFERENCES users (user_id) ON DELETE CASCADE,
  profile_visibility VARCHAR(20) NOT NULL DEFAULT 'public',
  posts_visibility VARCHAR(20) NOT NULL DEFAULT 'public',
  messages_allowed VARCHAR(20) NOT NULL DEFAULT 'everyone',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_privacy_profile_visibility CHECK (
    profile_visibility IN ('public', 'private', 'followers')
  ),
  CONSTRAINT chk_privacy_posts_visibility CHECK (
    posts_visibility IN ('public', 'private', 'followers')
  ),
  CONSTRAINT chk_privacy_messages_allowed CHECK (
    messages_allowed IN ('everyone', 'followers', 'friends', 'nobody')
  )
);

INSERT INTO user_settings (user_id)
SELECT u.user_id
FROM users u
WHERE NOT EXISTS (
  SELECT 1 FROM user_settings s WHERE s.user_id = u.user_id
);

INSERT INTO privacy_settings (user_id)
SELECT u.user_id
FROM users u
WHERE NOT EXISTS (
  SELECT 1 FROM privacy_settings p WHERE p.user_id = u.user_id
);
