/**
 * Allowed `reactions.reaction_type` values. Must stay in sync with
 * `migrations/011_extend_post_reaction_types.sql` CHECK constraint.
 */
export const POST_REACTION_TYPE_CODES = [
  'like',
  'love',
  'laugh',
  'sad',
  'wow',
  'angry',
] as const;

export type PostReactionTypeCode = (typeof POST_REACTION_TYPE_CODES)[number];

export function isPostReactionTypeCode(
  value: string,
): value is PostReactionTypeCode {
  return (POST_REACTION_TYPE_CODES as readonly string[]).includes(value);
}
