-- FCM device tokens for push notifications (one physical token maps to one row; reassigned on login)

CREATE TABLE IF NOT EXISTS user_push_tokens (
  fcm_token TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  platform VARCHAR(16),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_user_push_tokens_platform CHECK (
    platform IS NULL OR platform IN ('ios', 'android', 'web')
  )
);

CREATE INDEX IF NOT EXISTS idx_user_push_tokens_user_id ON user_push_tokens (user_id);
