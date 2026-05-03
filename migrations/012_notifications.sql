-- In-app notifications + push outbox (DATABASE.md §1.6), 3NF: types normalized, payload JSONB for variable metadata

CREATE TABLE IF NOT EXISTS notification_types (
  notification_type_id SMALLSERIAL PRIMARY KEY,
  type_code VARCHAR(64) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  default_push_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  default_in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT uq_notification_types_type_code UNIQUE (type_code)
);

INSERT INTO notification_types (type_code, description, default_push_enabled, default_in_app_enabled)
VALUES
  ('friend_request', 'Friend request received', TRUE, TRUE),
  ('friend_added', 'Friendship established', TRUE, TRUE),
  ('friend_new_post', 'Friend published a post', TRUE, TRUE),
  ('post_reaction', 'Reaction on your post', TRUE, TRUE),
  ('post_comment', 'Comment on your post', TRUE, TRUE),
  ('direct_message', 'Direct message received', TRUE, TRUE)
ON CONFLICT (type_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS notifications (
  notification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  notification_type_id SMALLINT NOT NULL REFERENCES notification_types (notification_type_id) ON DELETE RESTRICT,
  actor_user_id UUID REFERENCES users (user_id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_notifications_payload_object CHECK (jsonb_typeof(payload) = 'object')
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON notifications (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS user_notification_preferences (
  user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  notification_type_id SMALLINT NOT NULL REFERENCES notification_types (notification_type_id) ON DELETE CASCADE,
  push_enabled BOOLEAN NOT NULL,
  in_app_enabled BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, notification_type_id)
);

CREATE INDEX IF NOT EXISTS idx_user_notification_preferences_user
  ON user_notification_preferences (user_id);

CREATE TABLE IF NOT EXISTS notification_push_outbox (
  outbox_id BIGSERIAL PRIMARY KEY,
  notification_id UUID NOT NULL UNIQUE REFERENCES notifications (notification_id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  attempts SMALLINT NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  CONSTRAINT chk_notification_push_outbox_status CHECK (
    status IN ('pending', 'sent', 'failed')
  )
);

CREATE INDEX IF NOT EXISTS idx_notification_push_outbox_pending
  ON notification_push_outbox (status, created_at)
  WHERE status = 'pending';
