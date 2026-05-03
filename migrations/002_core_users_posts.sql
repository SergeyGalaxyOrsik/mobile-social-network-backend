-- Ядро: учётные записи, профили, медиа, посты (минимальный набор по DATABASE.md)

CREATE TABLE IF NOT EXISTS users (
  user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status_id SMALLINT NOT NULL DEFAULT 1 REFERENCES user_statuses (status_id),

  CONSTRAINT uq_users_email UNIQUE (email)
);

CREATE TABLE IF NOT EXISTS media_files (
  media_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  type VARCHAR(100) NOT NULL,
  path TEXT NOT NULL,
  size BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_media_files_user_id ON media_files (user_id);

CREATE TABLE IF NOT EXISTS profiles (
  profile_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  username VARCHAR(100) NOT NULL,
  bio TEXT,
  birth_date DATE,
  avatar_id UUID REFERENCES media_files (media_id) ON DELETE SET NULL,

  CONSTRAINT uq_profiles_user_id UNIQUE (user_id),
  CONSTRAINT uq_profiles_username UNIQUE (username)
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  role_id SMALLINT NOT NULL REFERENCES roles (role_id),

  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS posts (
  post_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  visibility VARCHAR(20) NOT NULL DEFAULT 'public',
  post_code VARCHAR(32) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_posts_visibility CHECK (
    visibility IN ('public', 'private', 'followers')
  ),
  CONSTRAINT uq_posts_post_code UNIQUE (post_code)
);

CREATE INDEX IF NOT EXISTS idx_posts_user_created ON posts (user_id, created_at DESC);
