/**
 * Stable notification type codes (aligned with `notification_types.type_code`).
 */
export const NOTIFICATION_TYPE = {
  FRIEND_REQUEST: 'friend_request',
  FRIEND_ADDED: 'friend_added',
  FRIEND_NEW_POST: 'friend_new_post',
  POST_REACTION: 'post_reaction',
  POST_COMMENT: 'post_comment',
  DIRECT_MESSAGE: 'direct_message',
} as const;

export type NotificationTypeCode =
  (typeof NOTIFICATION_TYPE)[keyof typeof NOTIFICATION_TYPE];
