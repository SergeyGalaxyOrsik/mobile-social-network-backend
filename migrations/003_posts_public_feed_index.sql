-- Индекс под ленту публичных постов (ORDER BY created_at DESC, post_id DESC)
CREATE INDEX IF NOT EXISTS idx_posts_public_created ON posts (
  created_at DESC,
  post_id DESC
) WHERE visibility = 'public';
