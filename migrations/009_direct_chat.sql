-- One-to-one (direct) chat between users; only friends may exchange messages.

CREATE TABLE IF NOT EXISTS direct_conversations (
  conversation_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_low_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  user_high_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_direct_conversations_ordered CHECK (user_low_id < user_high_id),
  CONSTRAINT uq_direct_conversations_pair UNIQUE (user_low_id, user_high_id)
);

CREATE INDEX IF NOT EXISTS idx_direct_conversations_user_high
  ON direct_conversations (user_high_id);

CREATE TABLE IF NOT EXISTS direct_messages (
  message_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES direct_conversations (conversation_id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_direct_messages_body_nonempty CHECK (length(trim(body)) > 0)
);

CREATE INDEX IF NOT EXISTS idx_direct_messages_conversation_created
  ON direct_messages (conversation_id, created_at DESC);
