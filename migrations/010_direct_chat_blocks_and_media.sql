-- Direct chat: user blocks (chat disabled both ways), media attachments on messages.

CREATE TABLE IF NOT EXISTS direct_user_blocks (
  blocker_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT chk_direct_user_blocks_no_self CHECK (blocker_id <> blocked_id)
);

CREATE INDEX IF NOT EXISTS idx_direct_user_blocks_blocked
  ON direct_user_blocks (blocked_id);

ALTER TABLE direct_messages
  DROP CONSTRAINT IF EXISTS chk_direct_messages_body_nonempty;

ALTER TABLE direct_messages
  ALTER COLUMN body SET DEFAULT '';

CREATE TABLE IF NOT EXISTS direct_message_attachments (
  message_id UUID NOT NULL REFERENCES direct_messages (message_id) ON DELETE CASCADE,
  media_id UUID NOT NULL REFERENCES media_files (media_id) ON DELETE CASCADE,
  sort_order INT NOT NULL DEFAULT 0,

  PRIMARY KEY (message_id, media_id)
);

CREATE INDEX IF NOT EXISTS idx_direct_message_attachments_message
  ON direct_message_attachments (message_id, sort_order);
