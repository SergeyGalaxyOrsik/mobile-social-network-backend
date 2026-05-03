-- Supplement for databases that applied `014_content_extensions_phase11.sql` before
-- `idx_content_views_user_last_viewed` was added (CREATE INDEX IF NOT EXISTS is idempotent).

CREATE INDEX IF NOT EXISTS idx_content_views_user_last_viewed
  ON content_views (user_id, last_viewed_at DESC);
