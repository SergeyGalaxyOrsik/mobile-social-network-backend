import { canViewerAccessPost } from './post-visibility';

describe('canViewerAccessPost', () => {
  const post = { user_id: 'author', visibility: 'public' };

  it('allows anyone for public posts', () => {
    expect(canViewerAccessPost(post, null)).toBe(true);
    expect(canViewerAccessPost(post, 'other')).toBe(true);
  });

  it('allows author for private posts', () => {
    const p = { ...post, visibility: 'private' };
    expect(canViewerAccessPost(p, null)).toBe(false);
    expect(canViewerAccessPost(p, 'author')).toBe(true);
    expect(canViewerAccessPost(p, 'other')).toBe(false);
  });

  it('allows author for followers-only posts', () => {
    const p = { ...post, visibility: 'followers' };
    expect(canViewerAccessPost(p, null)).toBe(false);
    expect(canViewerAccessPost(p, 'author')).toBe(true);
    expect(
      canViewerAccessPost(p, 'follower', {
        isFollowerOfAuthor: false,
        isFriendWithAuthor: false,
      }),
    ).toBe(false);
  });

  it('allows followers visibility for follower or friend when relations provided', () => {
    const p = { ...post, visibility: 'followers' };
    expect(
      canViewerAccessPost(p, 'follower', {
        isFollowerOfAuthor: true,
        isFriendWithAuthor: false,
      }),
    ).toBe(true);
    expect(
      canViewerAccessPost(p, 'friend', {
        isFollowerOfAuthor: false,
        isFriendWithAuthor: true,
      }),
    ).toBe(true);
  });
});
