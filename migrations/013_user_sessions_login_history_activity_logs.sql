-- Фаза 9: сессии (opaque refresh), история входов, журнал активности (DATABASE.md §1.8)
-- Нормализация: отдельные таблицы по доменам; JSONB только для полуструктурированных payload.

CREATE TABLE IF NOT EXISTS user_sessions (
  session_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  refresh_token_hash CHAR(64) NOT NULL,
  user_agent TEXT,
  ip_address INET,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_user_sessions_refresh_token_hash_hex CHECK (refresh_token_hash ~ '^[0-9a-f]{64}$')
);

COMMENT ON TABLE user_sessions IS 'Server-side refresh sessions; stores SHA-256 hex of opaque refresh token, never the raw token.';

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_sessions_refresh_token_hash
  ON user_sessions (refresh_token_hash);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_expires
  ON user_sessions (user_id, expires_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_sessions_active_by_user
  ON user_sessions (user_id)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS login_history (
  login_history_id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES users (user_id) ON DELETE CASCADE,
  email_attempted VARCHAR(255) NOT NULL,
  outcome VARCHAR(32) NOT NULL,
  ip_address INET,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_login_history_outcome CHECK (
    outcome IN (
      'success_login',
      'success_register',
      'failure_unknown_email',
      'failure_bad_password'
    )
  ),
  CONSTRAINT chk_login_history_user_outcome CHECK (
    (outcome = 'failure_unknown_email' AND user_id IS NULL)
    OR (outcome <> 'failure_unknown_email' AND user_id IS NOT NULL)
  )
);

COMMENT ON TABLE login_history IS 'Append-only authentication attempts for security audit; user_id NULL only for unknown-email failures.';

CREATE INDEX IF NOT EXISTS idx_login_history_user_created
  ON login_history (user_id, created_at DESC)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_login_history_created_at
  ON login_history (created_at DESC);

CREATE TABLE IF NOT EXISTS activity_logs (
  activity_log_id BIGSERIAL PRIMARY KEY,
  actor_user_id UUID REFERENCES users (user_id) ON DELETE CASCADE,
  event_type VARCHAR(96) NOT NULL,
  entity_type VARCHAR(64),
  entity_id UUID,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_activity_logs_entity_pair CHECK (
    (entity_id IS NULL AND entity_type IS NULL)
    OR (entity_id IS NOT NULL AND entity_type IS NOT NULL)
  )
);

COMMENT ON TABLE activity_logs IS 'Domain activity and audit events; payload is non-PII metadata where possible.';

CREATE INDEX IF NOT EXISTS idx_activity_logs_actor_created
  ON activity_logs (actor_user_id, created_at DESC)
  WHERE actor_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_activity_logs_entity
  ON activity_logs (entity_type, entity_id)
  WHERE entity_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at
  ON activity_logs (created_at DESC);
