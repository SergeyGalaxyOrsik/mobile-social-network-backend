-- Phase 11: saved posts, drafts (out of feed), deduped content views, custom user tags (not hashtags)

CREATE TABLE IF NOT EXISTS saved_posts (
  user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  post_id UUID NOT NULL REFERENCES posts (post_id) ON DELETE CASCADE,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, post_id)
);

CREATE INDEX IF NOT EXISTS idx_saved_posts_post_id ON saved_posts (post_id);
CREATE INDEX IF NOT EXISTS idx_saved_posts_user_saved_at ON saved_posts (user_id, saved_at DESC);

CREATE TABLE IF NOT EXISTS draft_posts (
  draft_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  visibility VARCHAR(20) NOT NULL DEFAULT 'public',
  post_code VARCHAR(32) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_draft_posts_visibility CHECK (
    visibility IN ('public', 'private', 'followers')
  ),
  CONSTRAINT uq_draft_posts_post_code UNIQUE (post_code)
);

CREATE INDEX IF NOT EXISTS idx_draft_posts_user_updated ON draft_posts (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS draft_post_media (
  draft_id UUID NOT NULL REFERENCES draft_posts (draft_id) ON DELETE CASCADE,
  media_id UUID NOT NULL REFERENCES media_files (media_id) ON DELETE CASCADE,
  sort_order SMALLINT NOT NULL DEFAULT 0,
  PRIMARY KEY (draft_id, media_id)
);

CREATE INDEX IF NOT EXISTS idx_draft_post_media_draft_id ON draft_post_media (draft_id);

-- One row per authenticated viewer per post; anonymous views are not stored here (see API docs / future aggregate).
CREATE TABLE IF NOT EXISTS content_views (
  user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  post_id UUID NOT NULL REFERENCES posts (post_id) ON DELETE CASCADE,
  first_viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, post_id)
);

CREATE INDEX IF NOT EXISTS idx_content_views_post_id ON content_views (post_id);
CREATE INDEX IF NOT EXISTS idx_content_views_user_last_viewed
  ON content_views (user_id, last_viewed_at DESC);

CREATE TABLE IF NOT EXISTS tags_custom (
  tag_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_tags_custom_name_trim CHECK (char_length(trim(name)) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_tags_custom_user_lower_name ON tags_custom (user_id, lower(trim(name)));

CREATE INDEX IF NOT EXISTS idx_tags_custom_user_id ON tags_custom (user_id);

CREATE TABLE IF NOT EXISTS saved_post_tags (
  user_id UUID NOT NULL,
  post_id UUID NOT NULL,
  tag_id UUID NOT NULL REFERENCES tags_custom (tag_id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, post_id, tag_id),
  CONSTRAINT fk_saved_post_tags_saved_post FOREIGN KEY (user_id, post_id)
    REFERENCES saved_posts (user_id, post_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_saved_post_tags_tag_id ON saved_post_tags (tag_id);

CREATE OR REPLACE FUNCTION fn_enforce_saved_post_tag_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM tags_custom t
    WHERE t.tag_id = NEW.tag_id AND t.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'saved_post_tags: tag_id must belong to user_id';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_saved_post_tags_owner ON saved_post_tags;

CREATE TRIGGER trg_saved_post_tags_owner
  BEFORE INSERT OR UPDATE ON saved_post_tags
  FOR EACH ROW
  EXECUTE FUNCTION fn_enforce_saved_post_tag_owner();
