-- Global social blocks (DATABASE.md §1.2): `blocks` + trigger to prune `follows`.
-- Extended in `013_blocks_consolidation_and_polymorphic_reports.sql`: friends / friend_requests cleanup,
-- `social_users_block_each_other` reads `blocks` only; legacy `direct_user_blocks` is dropped there.

CREATE TABLE IF NOT EXISTS blocks (
  blocker_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT chk_blocks_no_self CHECK (blocker_id <> blocked_id)
);

CREATE INDEX IF NOT EXISTS idx_blocks_blocked_id ON blocks (blocked_id);

CREATE OR REPLACE FUNCTION fn_blocks_after_insert_prune_follows()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  DELETE FROM follows f
  WHERE (f.follower_id = NEW.blocker_id AND f.following_id = NEW.blocked_id)
     OR (f.follower_id = NEW.blocked_id AND f.following_id = NEW.blocker_id);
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
    )
    OR EXISTS (
      SELECT 1
      FROM direct_user_blocks d
      WHERE (d.blocker_id = p_a AND d.blocked_id = p_b)
         OR (d.blocker_id = p_b AND d.blocked_id = p_a)
    ),
    FALSE
  );
$$;
