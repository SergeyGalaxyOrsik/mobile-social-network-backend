/**
 * Optional social relation from viewer to the post author (for `followers` visibility).
 */
export type PostViewerAuthorRelations = {
  readonly isFollowerOfAuthor: boolean;
  readonly isFriendWithAuthor: boolean;
};

/**
 * Resolves whether a viewer may read or mutate content for a post.
 * `followers` visibility allows the author, followers, and friends when `relations` is provided.
 */
export function canViewerAccessPost(
  post: { readonly visibility: string; readonly user_id: string },
  viewerUserId: string | null,
  relations?: PostViewerAuthorRelations | null,
): boolean {
  if (post.visibility === 'public') {
    return true;
  }
  if (viewerUserId === null) {
    return false;
  }
  if (post.user_id === viewerUserId) {
    return true;
  }
  if (post.visibility === 'private') {
    return false;
  }
  if (post.visibility === 'followers') {
    if (!relations) {
      return false;
    }
    return relations.isFollowerOfAuthor || relations.isFriendWithAuthor;
  }
  return false;
}
