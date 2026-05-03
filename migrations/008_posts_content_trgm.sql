-- Trigram index for fuzzy / similarity search on post bodies (pg_trgm from 006)

CREATE INDEX IF NOT EXISTS idx_posts_content_trgm
  ON posts USING gin (content gin_trgm_ops);
