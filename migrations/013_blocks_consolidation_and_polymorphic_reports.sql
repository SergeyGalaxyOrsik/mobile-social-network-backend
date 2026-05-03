-- Consolidate legacy `direct_user_blocks` into global `blocks`, extend trigger from 012.
-- `reports` / `report_reasons` / migration off `user_reports` live in `012_moderation.sql`.
-- Depends on: 010 (direct_user_blocks), 012_social_user_blocks.sql (blocks + trigger function name).

CREATE TABLE IF NOT EXISTS blocks (
  blocker_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT chk_blocks_no_self CHECK (blocker_id <> blocked_id)
);

CREATE INDEX IF NOT EXISTS idx_blocks_blocked_id ON blocks (blocked_id);

DO $$
BEGIN
  IF to_regclass('public.direct_user_blocks') IS NOT NULL THEN
    INSERT INTO blocks (blocker_id, blocked_id, created_at)
    SELECT dub.blocker_id, dub.blocked_id, dub.created_at
    FROM direct_user_blocks dub
    ON CONFLICT (blocker_id, blocked_id) DO NOTHING;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION fn_blocks_after_insert_prune_follows()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  low_id UUID;
  high_id UUID;
BEGIN
  DELETE FROM follows f
  WHERE (f.follower_id = NEW.blocker_id AND f.following_id = NEW.blocked_id)
     OR (f.follower_id = NEW.blocked_id AND f.following_id = NEW.blocker_id);

  DELETE FROM friend_requests fr
  WHERE (fr.requester_id = NEW.blocker_id AND fr.recipient_id = NEW.blocked_id)
     OR (fr.requester_id = NEW.blocked_id AND fr.recipient_id = NEW.blocker_id);

  low_id := LEAST(NEW.blocker_id, NEW.blocked_id);
  high_id := GREATEST(NEW.blocker_id, NEW.blocked_id);
  DELETE FROM friends fr
  WHERE fr.user_a_id = low_id AND fr.user_b_id = high_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_blocks_after_insert_prune_follows ON blocks;
CREATE TRIGGER trg_blocks_after_insert_prune_follows
  AFTER INSERT ON blocks
  FOR EACH ROW
  EXECUTE FUNCTION fn_blocks_after_insert_prune_follows();

CREATE OR REPLACE FUNCTION social_users_block_each_other(p_a UUID, p_b UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
  SELECT COALESCE(
    EXISTS (
      SELECT 1
      FROM blocks b
      WHERE (b.blocker_id = p_a AND b.blocked_id = p_b)
         OR (b.blocker_id = p_b AND b.blocked_id = p_a)
    ),
    FALSE
  );
$$;

DROP TABLE IF EXISTS direct_user_blocks;
