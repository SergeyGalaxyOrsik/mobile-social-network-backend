-- Хэштеги и связь постов (DATABASE.md §1.3): нормализованное имя (lowercase ASCII) для уникальности без citext

CREATE TABLE IF NOT EXISTS hashtags (
  hashtag_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(191) NOT NULL,

  CONSTRAINT uq_hashtags_name UNIQUE (name),
  CONSTRAINT chk_hashtags_name_normalized CHECK (
    name = lower(name)
    AND name ~ '^[a-z0-9_]{1,191}$'
  )
);

CREATE TABLE IF NOT EXISTS post_hashtags (
  post_id UUID NOT NULL REFERENCES posts (post_id) ON DELETE CASCADE,
  hashtag_id UUID NOT NULL REFERENCES hashtags (hashtag_id) ON DELETE CASCADE,

  PRIMARY KEY (post_id, hashtag_id)
);

-- Поиск постов по тегу: фильтр по hashtag_id с джойном к posts
CREATE INDEX IF NOT EXISTS idx_post_hashtags_hashtag_id ON post_hashtags (hashtag_id);
