-- Phase 7: moderation — report_reasons, unified reports, moderation logs, bans, ban_user (DATABASE.md §1.7)

CREATE TABLE IF NOT EXISTS report_reasons (
  reason_id SMALLSERIAL PRIMARY KEY,
  code VARCHAR(64) NOT NULL,
  label VARCHAR(120) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order SMALLINT NOT NULL DEFAULT 0,

  CONSTRAINT uq_report_reasons_code UNIQUE (code)
);

INSERT INTO report_reasons (code, label, sort_order) VALUES
  ('spam', 'Spam', 10),
  ('harassment', 'Harassment', 20),
  ('hate', 'Hate speech', 30),
  ('impersonation', 'Impersonation', 40),
  ('nudity', 'Nudity / sexual content', 50),
  ('scam', 'Scam / fraud', 60),
  ('other', 'Other', 100)
ON CONFLICT ON CONSTRAINT uq_report_reasons_code DO NOTHING;

CREATE TABLE IF NOT EXISTS reports (
  report_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  target_type VARCHAR(20) NOT NULL,
  target_user_id UUID REFERENCES users (user_id) ON DELETE CASCADE,
  target_post_id UUID REFERENCES posts (post_id) ON DELETE CASCADE,
  target_comment_id UUID REFERENCES comments (comment_id) ON DELETE CASCADE,
  reason_id SMALLINT NOT NULL REFERENCES report_reasons (reason_id),
  details TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  reviewed_by UUID REFERENCES users (user_id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  resolution_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_reports_target_type CHECK (target_type IN ('user', 'post', 'comment')),
  CONSTRAINT chk_reports_status CHECK (status IN ('pending', 'triaged', 'resolved', 'dismissed')),
  CONSTRAINT chk_reports_target_consistency CHECK (
    (target_type = 'user' AND target_user_id IS NOT NULL AND target_post_id IS NULL AND target_comment_id IS NULL)
    OR (target_type = 'post' AND target_post_id IS NOT NULL AND target_user_id IS NULL AND target_comment_id IS NULL)
    OR (target_type = 'comment' AND target_comment_id IS NOT NULL AND target_user_id IS NULL AND target_post_id IS NULL)
  ),
  CONSTRAINT chk_reports_no_self_user CHECK (
    target_type <> 'user' OR reporter_id <> target_user_id
  )
);

CREATE INDEX IF NOT EXISTS idx_reports_status_created
  ON reports (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reports_reporter_created
  ON reports (reporter_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reports_target_user
  ON reports (target_user_id, created_at DESC)
  WHERE target_type = 'user';

CREATE INDEX IF NOT EXISTS idx_reports_target_post
  ON reports (target_post_id, created_at DESC)
  WHERE target_type = 'post';

INSERT INTO reports (
  report_id,
  reporter_id,
  target_type,
  target_user_id,
  target_post_id,
  target_comment_id,
  reason_id,
  details,
  status,
  created_at
)
SELECT
  ur.report_id,
  ur.reporter_id,
  'user',
  ur.reported_user_id,
  NULL,
  NULL,
  rr.reason_id,
  ur.details,
  'pending',
  ur.created_at
FROM user_reports ur
INNER JOIN report_reasons rr ON rr.code = ur.reason_code
WHERE NOT EXISTS (SELECT 1 FROM reports r WHERE r.report_id = ur.report_id);

INSERT INTO reports (
  report_id,
  reporter_id,
  target_type,
  target_user_id,
  target_post_id,
  target_comment_id,
  reason_id,
  details,
  status,
  created_at
)
SELECT
  ur.report_id,
  ur.reporter_id,
  'user',
  ur.reported_user_id,
  NULL,
  NULL,
  (SELECT reason_id FROM report_reasons WHERE code = 'other' LIMIT 1),
  ur.details,
  'pending',
  ur.created_at
FROM user_reports ur
WHERE NOT EXISTS (
  SELECT 1 FROM report_reasons rr WHERE rr.code = ur.reason_code
)
AND NOT EXISTS (SELECT 1 FROM reports r WHERE r.report_id = ur.report_id);

DROP TABLE IF EXISTS user_reports;

CREATE TABLE IF NOT EXISTS moderation_action_types (
  action_type_id SMALLSERIAL PRIMARY KEY,
  code VARCHAR(64) NOT NULL,
  label VARCHAR(120) NOT NULL,

  CONSTRAINT uq_moderation_action_types_code UNIQUE (code)
);

INSERT INTO moderation_action_types (code, label) VALUES
  ('warn', 'Warning issued'),
  ('content_delete', 'Content removed'),
  ('user_ban', 'User banned'),
  ('report_status_change', 'Report status updated')
ON CONFLICT ON CONSTRAINT uq_moderation_action_types_code DO NOTHING;

CREATE TABLE IF NOT EXISTS moderation_logs (
  log_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  moderator_id UUID NOT NULL REFERENCES users (user_id) ON DELETE RESTRICT,
  subject_user_id UUID REFERENCES users (user_id) ON DELETE SET NULL,
  report_id UUID REFERENCES reports (report_id) ON DELETE SET NULL,
  action_type_id SMALLINT NOT NULL REFERENCES moderation_action_types (action_type_id),
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_moderation_logs_moderator_created
  ON moderation_logs (moderator_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_moderation_logs_report
  ON moderation_logs (report_id)
  WHERE report_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS bans (
  ban_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  issued_by UUID NOT NULL REFERENCES users (user_id) ON DELETE RESTRICT,
  reason_text TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ,
  lifted_at TIMESTAMPTZ,
  lifted_by UUID REFERENCES users (user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_bans_window CHECK (ends_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_bans_user_created ON bans (user_id, created_at DESC);

-- Later migrations replace this with a PROCEDURE of the same signature; DROP ROUTINE
-- allows `docker compose run migrate` to re-apply files in order without "cannot change routine kind".
DROP ROUTINE IF EXISTS ban_user(UUID, UUID, TEXT, TIMESTAMPTZ);

CREATE OR REPLACE FUNCTION ban_user(
  p_subject_user_id UUID,
  p_issuer_user_id UUID,
  p_reason TEXT,
  p_ends_at TIMESTAMPTZ DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_ban_id UUID;
  v_action_type_id SMALLINT;
BEGIN
  IF p_subject_user_id = p_issuer_user_id THEN
    RAISE EXCEPTION 'cannot_ban_self';
  END IF;
  SELECT mat.action_type_id INTO v_action_type_id
  FROM moderation_action_types mat
  WHERE mat.code = 'user_ban'
  LIMIT 1;
  IF v_action_type_id IS NULL THEN
    RAISE EXCEPTION 'missing_action_type_user_ban';
  END IF;
  UPDATE users SET status_id = 2 WHERE user_id = p_subject_user_id;
  INSERT INTO bans (user_id, issued_by, reason_text, ends_at)
  VALUES (p_subject_user_id, p_issuer_user_id, p_reason, p_ends_at)
  RETURNING ban_id INTO v_ban_id;
  INSERT INTO moderation_logs (
    moderator_id,
    subject_user_id,
    report_id,
    action_type_id,
    details
  ) VALUES (
    p_issuer_user_id,
    p_subject_user_id,
    NULL,
    v_action_type_id,
    jsonb_build_object('ban_id', v_ban_id, 'ends_at', p_ends_at)
  );
  RETURN v_ban_id;
END;
$$;
