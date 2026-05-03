-- Реакции на посты, комментарии и лайки комментариев (DATABASE.md §1.4)

CREATE TABLE IF NOT EXISTS reactions (
  user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  post_id UUID NOT NULL REFERENCES posts (post_id) ON DELETE CASCADE,
  reaction_type VARCHAR(20) NOT NULL DEFAULT 'like',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, post_id, reaction_type),
  CONSTRAINT chk_reactions_type CHECK (reaction_type IN ('like'))
);

CREATE INDEX IF NOT EXISTS idx_reactions_post_id ON reactions (post_id);

CREATE TABLE IF NOT EXISTS comments (
  comment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES posts (post_id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comments_post_created ON comments (post_id, created_at DESC);

CREATE TABLE IF NOT EXISTS comment_likes (
  user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  comment_id UUID NOT NULL REFERENCES comments (comment_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, comment_id)
);

CREATE INDEX IF NOT EXISTS idx_comment_likes_comment_id ON comment_likes (comment_id);
