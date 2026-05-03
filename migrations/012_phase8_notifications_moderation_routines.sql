-- Phase 8: notifications, moderation primitives, engagement counters, triggers, routines (DATABASE.md §2, DATABASE_IMPLEMENTATION_PLAN §8)

-- ---------------------------------------------------------------------------
-- 8.4 Denormalized counters on posts (see docs/adr/0001-post-engagement-counters.md)
-- ---------------------------------------------------------------------------
ALTER TABLE posts
  ADD COLUMN IF NOT EXISTS likes_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS comments_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS view_count BIGINT NOT NULL DEFAULT 0;

UPDATE posts p
SET
  likes_count = COALESCE(
    (SELECT COUNT(*)::INTEGER FROM reactions r WHERE r.post_id = p.post_id AND r.reaction_type = 'like'),
    0
  ),
  comments_count = COALESCE(
    (SELECT COUNT(*)::INTEGER FROM comments c WHERE c.post_id = p.post_id),
    0
  );

COMMENT ON COLUMN posts.likes_count IS 'Count of like reactions only; maintained by triggers.';
COMMENT ON COLUMN posts.comments_count IS 'Total comments; maintained by triggers.';
COMMENT ON COLUMN posts.view_count IS 'Opaque view counter for ranking; app or future content_views populates.';

-- ---------------------------------------------------------------------------
-- Notification catalog and inbox (phase 6 dependency; required for 8.3 / 8.7)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notification_types (
  notification_type_id SMALLSERIAL PRIMARY KEY,
  code VARCHAR(40) NOT NULL,

  CONSTRAINT uq_notification_types_code UNIQUE (code)
);

INSERT INTO notification_types (code) VALUES
  ('post_like'),
  ('post_comment'),
  ('new_post')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS notifications (
  notification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users (user_id) ON DELETE SET NULL,
  notification_type_id SMALLINT NOT NULL REFERENCES notification_types (notification_type_id),
  post_id UUID REFERENCES posts (post_id) ON DELETE CASCADE,
  comment_id UUID REFERENCES comments (comment_id) ON DELETE SET NULL,
  payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created
  ON notifications (recipient_user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Moderation (phase 7 minimal slice for ban_user procedure)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS moderation_actions (
  action_id SMALLSERIAL PRIMARY KEY,
  code VARCHAR(40) NOT NULL,

  CONSTRAINT uq_moderation_actions_code UNIQUE (code)
);

INSERT INTO moderation_actions (code) VALUES
  ('warn'),
  ('delete_content'),
  ('ban')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS moderation_logs (
  log_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  moderator_id UUID NOT NULL REFERENCES users (user_id) ON DELETE RESTRICT,
  action_id SMALLINT NOT NULL REFERENCES moderation_actions (action_id),
  target_user_id UUID REFERENCES users (user_id) ON DELETE SET NULL,
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_moderation_logs_target_created
  ON moderation_logs (target_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS bans (
  ban_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  moderator_id UUID NOT NULL REFERENCES users (user_id) ON DELETE RESTRICT,
  reason TEXT NOT NULL,
  ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bans_user_created ON bans (user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 8.1 Self-follow: single source of truth is chk_follows_no_self on follows (no extra trigger).
-- ---------------------------------------------------------------------------
COMMENT ON CONSTRAINT chk_follows_no_self ON follows IS
  'Invariant: follower_id <> following_id. Do not duplicate with a BEFORE INSERT trigger.';

-- ---------------------------------------------------------------------------
-- 8.2 Post delete: comments/reactions already use ON DELETE CASCADE; no redundant DELETE trigger.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Counter maintenance: reactions (likes only) and comments
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION trg_reactions_maintain_likes_count()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.reaction_type = 'like' THEN
    UPDATE posts SET likes_count = likes_count + 1 WHERE post_id = NEW.post_id;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' AND OLD.reaction_type = 'like' THEN
    UPDATE posts SET likes_count = GREATEST(0, likes_count - 1) WHERE post_id = OLD.post_id;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    RETURN NEW;
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_reactions_likes_count ON reactions;
CREATE TRIGGER trg_reactions_likes_count
  AFTER INSERT OR DELETE ON reactions
  FOR EACH ROW
  EXECUTE FUNCTION trg_reactions_maintain_likes_count();

CREATE OR REPLACE FUNCTION trg_comments_maintain_comments_count()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE posts SET comments_count = comments_count + 1 WHERE post_id = NEW.post_id;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    UPDATE posts SET comments_count = GREATEST(0, comments_count - 1) WHERE post_id = OLD.post_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_comments_count ON comments;
CREATE TRIGGER trg_comments_count
  AFTER INSERT OR DELETE ON comments
  FOR EACH ROW
  EXECUTE FUNCTION trg_comments_maintain_comments_count();

-- ---------------------------------------------------------------------------
-- 8.7 send_notification — single insertion contract (used by triggers and app)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION send_notification(
  p_recipient_user_id UUID,
  p_actor_user_id UUID,
  p_type_code VARCHAR(40),
  p_post_id UUID DEFAULT NULL,
  p_comment_id UUID DEFAULT NULL,
  p_payload JSONB DEFAULT '{}'::JSONB
) RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_type_id SMALLINT;
  v_id UUID;
BEGIN
  SELECT nt.notification_type_id INTO v_type_id
  FROM notification_types nt
  WHERE nt.code = p_type_code;
  IF v_type_id IS NULL THEN
    RAISE EXCEPTION 'unknown_notification_type: %', p_type_code;
  END IF;
  INSERT INTO notifications (
    recipient_user_id,
    actor_user_id,
    notification_type_id,
    post_id,
    comment_id,
    payload
  )
  VALUES (
    p_recipient_user_id,
    p_actor_user_id,
    v_type_id,
    p_post_id,
    p_comment_id,
    p_payload
  )
  RETURNING notification_id INTO v_id;
  RETURN v_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 8.3 Triggers: like / comment -> notification row (inbox). Push/outbox stays in app layer.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION trg_reactions_notify_post_like()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_author UUID;
BEGIN
  IF NEW.reaction_type <> 'like' THEN
    RETURN NEW;
  END IF;
  SELECT p.user_id INTO v_author FROM posts p WHERE p.post_id = NEW.post_id;
  IF v_author IS NULL OR v_author = NEW.user_id THEN
    RETURN NEW;
  END IF;
  PERFORM send_notification(
    v_author,
    NEW.user_id,
    'post_like',
    NEW.post_id,
    NULL,
    jsonb_build_object('post_id', NEW.post_id, 'reaction_type', NEW.reaction_type)
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reactions_notify_like ON reactions;
CREATE TRIGGER trg_reactions_notify_like
  AFTER INSERT ON reactions
  FOR EACH ROW
  EXECUTE FUNCTION trg_reactions_notify_post_like();

CREATE OR REPLACE FUNCTION trg_comments_notify_post_author()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_author UUID;
BEGIN
  SELECT p.user_id INTO v_author FROM posts p WHERE p.post_id = NEW.post_id;
  IF v_author IS NULL OR v_author = NEW.user_id THEN
    RETURN NEW;
  END IF;
  PERFORM send_notification(
    v_author,
    NEW.user_id,
    'post_comment',
    NEW.post_id,
    NEW.comment_id,
    jsonb_build_object('post_id', NEW.post_id, 'comment_id', NEW.comment_id)
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_comments_notify_author ON comments;
CREATE TRIGGER trg_comments_notify_author
  AFTER INSERT ON comments
  FOR EACH ROW
  EXECUTE FUNCTION trg_comments_notify_post_author();

-- ---------------------------------------------------------------------------
-- 8.5 create_post — transactional post + media + hashtags; optional follower fanout (use sparingly)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION create_post(
  p_user_id UUID,
  p_content TEXT,
  p_visibility TEXT,
  p_media_ids UUID[] DEFAULT ARRAY[]::UUID[],
  p_hashtag_names TEXT[] DEFAULT ARRAY[]::TEXT[],
  p_notify_followers BOOLEAN DEFAULT FALSE
) RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_post_id UUID;
  v_post_code VARCHAR(32);
  v_bad_media INTEGER;
  v_name TEXT;
  v_hid UUID;
BEGIN
  IF p_visibility NOT IN ('public', 'private', 'followers') THEN
    RAISE EXCEPTION 'invalid_visibility: %', p_visibility;
  END IF;
  IF cardinality(p_media_ids) > 0 THEN
    SELECT COUNT(*)::INTEGER INTO v_bad_media
    FROM unnest(p_media_ids) AS m(mid)
    LEFT JOIN media_files mf ON mf.media_id = mid AND mf.user_id = p_user_id AND mf.upload_status = 'ready'
    WHERE mf.media_id IS NULL;
    IF v_bad_media > 0 THEN
      RAISE EXCEPTION 'invalid_or_unready_media_for_user';
    END IF;
  END IF;
  v_post_code := substring(replace(gen_random_uuid()::TEXT, '-', ''), 1, 21);
  INSERT INTO posts (user_id, content, visibility, post_code)
  VALUES (p_user_id, p_content, p_visibility, v_post_code)
  RETURNING post_id INTO v_post_id;
  FOR v_i IN 1..cardinality(p_media_ids) LOOP
    INSERT INTO post_media (post_id, media_id, sort_order)
    VALUES (v_post_id, p_media_ids[v_i], v_i - 1)
    ON CONFLICT DO NOTHING;
  END LOOP;
  FOREACH v_name IN ARRAY p_hashtag_names LOOP
    v_name := lower(trim(v_name));
    IF v_name IS NULL OR v_name = '' THEN
      CONTINUE;
    END IF;
    IF v_name !~ '^[a-z0-9_]{1,191}$' THEN
      RAISE EXCEPTION 'invalid_hashtag_name: %', v_name;
    END IF;
    INSERT INTO hashtags (name) VALUES (v_name) ON CONFLICT (name) DO NOTHING;
    SELECT h.hashtag_id INTO v_hid FROM hashtags h WHERE h.name = v_name;
    INSERT INTO post_hashtags (post_id, hashtag_id)
    VALUES (v_post_id, v_hid)
    ON CONFLICT DO NOTHING;
  END LOOP;
  IF p_notify_followers THEN
    INSERT INTO notifications (
      recipient_user_id,
      actor_user_id,
      notification_type_id,
      post_id,
      payload
    )
    SELECT
      f.follower_id,
      p_user_id,
      nt.notification_type_id,
      v_post_id,
      jsonb_build_object('post_id', v_post_id)
    FROM follows f
    INNER JOIN notification_types nt ON nt.code = 'new_post'
    WHERE f.following_id = p_user_id
      AND f.follower_id <> p_user_id;
  END IF;
  RETURN v_post_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 8.6 ban_user — log + ban row + suspend + strip follows (content policy stays app-specific)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE ban_user(
  p_moderator_id UUID,
  p_target_user_id UUID,
  p_reason TEXT,
  p_ends_at TIMESTAMPTZ DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_action_id SMALLINT;
BEGIN
  IF p_moderator_id = p_target_user_id THEN
    RAISE EXCEPTION 'cannot_ban_self';
  END IF;
  SELECT ma.action_id INTO v_action_id FROM moderation_actions ma WHERE ma.code = 'ban';
  IF v_action_id IS NULL THEN
    RAISE EXCEPTION 'moderation_action_ban_missing';
  END IF;
  INSERT INTO bans (user_id, moderator_id, reason, ends_at)
  VALUES (p_target_user_id, p_moderator_id, p_reason, p_ends_at);
  INSERT INTO moderation_logs (moderator_id, action_id, target_user_id, details)
  VALUES (
    p_moderator_id,
    v_action_id,
    p_target_user_id,
    jsonb_build_object('reason', p_reason, 'ends_at', p_ends_at)
  );
  UPDATE users SET status_id = 2 WHERE user_id = p_target_user_id;
  DELETE FROM follows f
  WHERE f.follower_id = p_target_user_id OR f.following_id = p_target_user_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 8.9 Mutual friends (canonical friends table with user_a_id < user_b_id)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION get_mutual_friends(p_user_a UUID, p_user_b UUID)
RETURNS TABLE (mutual_user_id UUID)
LANGUAGE SQL
STABLE
AS $$
  SELECT DISTINCT f1.other_id AS mutual_user_id
  FROM (
    SELECT CASE WHEN fr.user_a_id = p_user_a THEN fr.user_b_id ELSE fr.user_a_id END AS other_id
    FROM friends fr
    WHERE fr.user_a_id = p_user_a OR fr.user_b_id = p_user_a
  ) AS f1
  INNER JOIN (
    SELECT CASE WHEN fr.user_a_id = p_user_b THEN fr.user_b_id ELSE fr.user_a_id END AS other_id
    FROM friends fr
    WHERE fr.user_a_id = p_user_b OR fr.user_b_id = p_user_b
  ) AS f2 ON f2.other_id = f1.other_id
  WHERE f1.other_id NOT IN (p_user_a, p_user_b);
$$;

-- ---------------------------------------------------------------------------
-- 8.10 Popularity score (heuristic; tune weights with product/analytics)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION calculate_popularity_score(p_post_id UUID)
RETURNS NUMERIC
LANGUAGE SQL
STABLE
AS $$
  SELECT
    (p.likes_count::NUMERIC + 2.0 * p.comments_count::NUMERIC + 0.01 * LN(1.0 + p.view_count::NUMERIC))
    / (
      1.0 + (
        GREATEST(EXTRACT(EPOCH FROM (NOW() - p.created_at)) / 3600.0, 0.0) / 24.0
      )
    )
  FROM posts p
  WHERE p.post_id = p_post_id;
$$;
