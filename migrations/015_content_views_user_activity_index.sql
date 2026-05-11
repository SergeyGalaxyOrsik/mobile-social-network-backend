CREATE INDEX IF NOT EXISTS idx_content_views_user_last_viewed
  ON content_views (user_id, last_viewed_at DESC);
