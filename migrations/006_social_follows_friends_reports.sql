-- Social graph: follows, friend requests, friends; user reports; fuzzy search support

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS follows (
  follower_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  following_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  PRIMARY KEY (follower_id, following_id),
  CONSTRAINT chk_follows_no_self CHECK (follower_id <> following_id)
);

CREATE INDEX IF NOT EXISTS idx_follows_following_id ON follows (following_id);
CREATE INDEX IF NOT EXISTS idx_follows_follower_id ON follows (follower_id);

CREATE TABLE IF NOT EXISTS friend_requests (
  request_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,

  CONSTRAINT chk_friend_requests_no_self CHECK (requester_id <> recipient_id),
  CONSTRAINT chk_friend_requests_status CHECK (
    status IN ('pending', 'accepted', 'declined', 'cancelled')
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_friend_requests_pending_pair
  ON friend_requests (requester_id, recipient_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_friend_requests_recipient_pending
  ON friend_requests (recipient_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_friend_requests_requester_pending
  ON friend_requests (requester_id)
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS friends (
  user_a_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  user_b_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  PRIMARY KEY (user_a_id, user_b_id),
  CONSTRAINT chk_friends_ordered CHECK (user_a_id < user_b_id)
);

CREATE INDEX IF NOT EXISTS idx_friends_user_b ON friends (user_b_id);

CREATE TABLE IF NOT EXISTS user_reports (
  report_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  reported_user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  reason_code VARCHAR(40) NOT NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_user_reports_no_self CHECK (reporter_id <> reported_user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_reports_reported_created
  ON user_reports (reported_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_profiles_username_trgm
  ON profiles USING gin (username gin_trgm_ops);
