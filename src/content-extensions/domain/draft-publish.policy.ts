/**
 * Drafts carry a unique `post_code` for client-side deep links while they live in `draft_posts`.
 * On publish, a new row is inserted into `posts` with a **fresh** `post_code` (same generator as
 * direct post creation). The draft row is removed; the draft `post_code` is no longer valid for lookup.
 */
export const DRAFT_PUBLISH_ASSIGNS_NEW_POST_CODE = true as const;
