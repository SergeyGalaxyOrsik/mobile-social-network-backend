-- ---------------------------------------------------------------------------
-- Direct messages: one receipt row per message for the recipient (read cursor)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS direct_message_receipts (
  message_id UUID NOT NULL REFERENCES direct_messages (message_id) ON DELETE CASCADE,
  recipient_user_id UUID NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ,
  PRIMARY KEY (message_id, recipient_user_id)
);

CREATE INDEX IF NOT EXISTS idx_direct_message_receipts_recipient_read
  ON direct_message_receipts (recipient_user_id)
  WHERE read_at IS NULL;

CREATE OR REPLACE FUNCTION trg_direct_messages_after_insert_delivery_receipt()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  peer_id UUID;
BEGIN
  SELECT
    CASE
      WHEN c.user_low_id = NEW.sender_id THEN c.user_high_id
      ELSE c.user_low_id
    END INTO peer_id
  FROM direct_conversations c
  WHERE c.conversation_id = NEW.conversation_id;
  IF peer_id IS NOT NULL THEN
    INSERT INTO direct_message_receipts (message_id, recipient_user_id, delivered_at)
    VALUES (NEW.message_id, peer_id, NOW())
    ON CONFLICT (message_id, recipient_user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_direct_messages_after_insert_delivery_receipt ON direct_messages;
CREATE TRIGGER trg_direct_messages_after_insert_delivery_receipt
  AFTER INSERT ON direct_messages
  FOR EACH ROW
  EXECUTE FUNCTION trg_direct_messages_after_insert_delivery_receipt();

INSERT INTO direct_message_receipts (message_id, recipient_user_id, delivered_at)
SELECT
  m.message_id,
  CASE
    WHEN c.user_low_id = m.sender_id THEN c.user_high_id
    ELSE c.user_low_id
  END,
  m.created_at
FROM direct_messages m
INNER JOIN direct_conversations c ON c.conversation_id = m.conversation_id
ON CONFLICT (message_id, recipient_user_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Extend ban_user: strip friend graph edges (plan §12.4 side effects)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE ban_user(
  p_moderator_id UUID,
  p_target_user_id UUID,
  p_reason TEXT,
  p_ends_at TIMESTAMPTZ DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_action_type_id SMALLINT;
  v_ban_id UUID;
BEGIN
  IF p_moderator_id = p_target_user_id THEN
    RAISE EXCEPTION 'cannot_ban_self';
  END IF;
  SELECT mat.action_type_id INTO v_action_type_id
  FROM moderation_action_types mat
  WHERE mat.code = 'user_ban'
  LIMIT 1;
  IF v_action_type_id IS NULL THEN
    RAISE EXCEPTION 'missing_action_type_user_ban';
  END IF;
  UPDATE users SET status_id = 2 WHERE user_id = p_target_user_id;
  INSERT INTO bans (user_id, issued_by, reason_text, ends_at)
  VALUES (p_target_user_id, p_moderator_id, p_reason, p_ends_at)
  RETURNING ban_id INTO v_ban_id;
  INSERT INTO moderation_logs (
    moderator_id,
    subject_user_id,
    report_id,
    action_type_id,
    details
  ) VALUES (
    p_moderator_id,
    p_target_user_id,
    NULL,
    v_action_type_id,
    jsonb_build_object('ban_id', v_ban_id, 'ends_at', p_ends_at)
  );
  DELETE FROM follows f
  WHERE f.follower_id = p_target_user_id OR f.following_id = p_target_user_id;
  DELETE FROM friend_requests frq
  WHERE frq.requester_id = p_target_user_id OR frq.recipient_id = p_target_user_id;
  DELETE FROM friends fri
  WHERE fri.user_a_id = p_target_user_id OR fri.user_b_id = p_target_user_id;
END;
$$;
