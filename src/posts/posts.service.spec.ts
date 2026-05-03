import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { MediaService } from '../media/media.service';
import { S3Service } from '../storage/s3.service';
import { NotificationComposerService } from '../notifications/notification-composer.service';
import { SocialGraphRepository } from '../social/social-graph.repository';
import { UserBlocksService } from '../social/user-blocks.service';
import { PostsSearchSort } from './dto/posts-search-query.dto';
import {
  PostsRepository,
  type PostFeedRow,
  type PostRow,
} from './posts.repository';
import { PostsService } from './posts.service';

const testAuthor = {
  username: 'tester',
  bio: null as string | null,
  avatar_id: null as string | null,
  avatar_path: null as string | null,
};

describe('PostsService', () => {
  let service: PostsService;
  let repo: {
    create: jest.Mock;
    createWithMedia: jest.Mock;
    findPublicFeedPaginated: jest.Mock;
    findPublicFeedByHashtagPaginated: jest.Mock;
    findPostsSearchPaginated: jest.Mock;
    findPostWithMediaById: jest.Mock;
  };
  let media: { filterReadyMediaIdsForUser: jest.Mock };
  let s3: { publicUrlForKey: jest.Mock };
  let socialGraph: {
    findViewerToAuthorRelation: jest.Mock;
    listFriendUserIds: jest.Mock;
  };
  let notificationComposer: { scheduleFriendNewPost: jest.Mock };
  let userBlocks: { isEitherUserBlockingOther: jest.Mock };

  beforeEach(async () => {
    repo = {
      create: jest.fn(),
      createWithMedia: jest.fn(),
      findPublicFeedPaginated: jest.fn(),
      findPublicFeedByHashtagPaginated: jest.fn(),
      findPostsSearchPaginated: jest.fn(),
      findPostWithMediaById: jest.fn(),
    };
    media = {
      filterReadyMediaIdsForUser: jest.fn(),
    };
    s3 = {
      publicUrlForKey: jest.fn((key: string) => `http://base/${key}`),
    };
    socialGraph = {
      findViewerToAuthorRelation: jest
        .fn()
        .mockResolvedValue({ isFollower: false, isFriend: false }),
      listFriendUserIds: jest.fn().mockResolvedValue([]),
    };
    notificationComposer = { scheduleFriendNewPost: jest.fn() };
    userBlocks = {
      isEitherUserBlockingOther: jest.fn().mockResolvedValue(false),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PostsService,
        { provide: PostsRepository, useValue: repo },
        { provide: MediaService, useValue: media },
        { provide: S3Service, useValue: s3 },
        {
          provide: ConfigService,
          useValue: { get: jest.fn().mockReturnValue(undefined) },
        },
        { provide: SocialGraphRepository, useValue: socialGraph },
        { provide: UserBlocksService, useValue: userBlocks },
        { provide: NotificationComposerService, useValue: notificationComposer },
      ],
    }).compile();

    service = module.get(PostsService);
  });

  it('uses default visibility public', async () => {
    const row: PostRow = {
      post_id: 'p1',
      user_id: 'u1',
      content: 'hello',
      visibility: 'public',
      post_code: 'code',
      created_at: new Date(),
      updated_at: new Date(),
    };
    const feedRow: PostFeedRow = {
      ...row,
      author: testAuthor,
      media: [],
      hashtags: [],
      likes_count: 0,
      comments_count: 0,
    };
    repo.createWithMedia.mockResolvedValue(row);
    repo.findPostWithMediaById.mockResolvedValue(feedRow);

    const result = await service.create('u1', { content: 'hello' });
    expect(repo.createWithMedia).toHaveBeenCalledWith(
      'u1',
      'hello',
      'public',
      [],
      [],
    );
    expect(result.post_id).toBe('p1');
    expect(result.media).toEqual([]);
    expect(result.author).toEqual({
      username: 'tester',
      bio: null,
      avatar: { media_id: null, url: null },
    });
  });

  it('passes custom visibility', async () => {
    const row: PostRow = {
      post_id: 'p1',
      user_id: 'u1',
      content: 'x',
      visibility: 'private',
      post_code: 'c',
      created_at: new Date(),
      updated_at: new Date(),
    };
    const feedRow: PostFeedRow = {
      ...row,
      author: testAuthor,
      media: [],
      hashtags: [],
      likes_count: 0,
      comments_count: 0,
    };
    repo.createWithMedia.mockResolvedValue(row);
    repo.findPostWithMediaById.mockResolvedValue(feedRow);

    await service.create('u1', { content: 'x', visibility: 'private' });
    expect(repo.createWithMedia).toHaveBeenCalledWith('u1', 'x', 'private', [], []);
    expect(notificationComposer.scheduleFriendNewPost).not.toHaveBeenCalled();
  });

  it('create schedules friend post push for public visibility when friends exist', async () => {
    const row: PostRow = {
      post_id: 'p1',
      user_id: 'u1',
      content: 'hello',
      visibility: 'public',
      post_code: 'code',
      created_at: new Date(),
      updated_at: new Date(),
    };
    const feedRow: PostFeedRow = {
      ...row,
      author: testAuthor,
      media: [],
      hashtags: [],
      likes_count: 0,
      comments_count: 0,
    };
    repo.createWithMedia.mockResolvedValue(row);
    repo.findPostWithMediaById.mockResolvedValue(feedRow);
    socialGraph.listFriendUserIds.mockResolvedValue(['u1', 'f1', 'f2']);
    await service.create('u1', { content: 'hello' });
    expect(notificationComposer.scheduleFriendNewPost).toHaveBeenCalledWith({
      recipientUserIds: ['f1', 'f2'],
      postId: 'p1',
      postCode: 'code',
      authorUserId: 'u1',
      authorUsername: 'tester',
    });
  });

  it('create passes deduplicated normalized hashtags from content', async () => {
    const row: PostRow = {
      post_id: 'p1',
      user_id: 'u1',
      content: 'Hi #Alpha #beta #Alpha',
      visibility: 'public',
      post_code: 'code',
      created_at: new Date(),
      updated_at: new Date(),
    };
    const feedRow: PostFeedRow = {
      ...row,
      author: testAuthor,
      media: [],
      hashtags: ['alpha', 'beta'],
      likes_count: 0,
      comments_count: 0,
    };
    repo.createWithMedia.mockResolvedValue(row);
    repo.findPostWithMediaById.mockResolvedValue(feedRow);
    await service.create('u1', { content: 'Hi #Alpha #beta #Alpha' });
    expect(repo.createWithMedia).toHaveBeenCalledWith(
      'u1',
      'Hi #Alpha #beta #Alpha',
      'public',
      [],
      ['alpha', 'beta'],
    );
  });

  it('getFeed uses default limit and offset', async () => {
    repo.findPublicFeedPaginated.mockResolvedValue({ rows: [], total: 0 });
    const result = await service.getFeed({});
    expect(repo.findPublicFeedPaginated).toHaveBeenCalledWith(20, 0);
    expect(result).toEqual({ items: [], total: 0 });
  });

  it('getFeed passes limit and offset and maps media urls', async () => {
    const created = new Date();
    const feedRow: PostFeedRow = {
      post_id: 'p1',
      user_id: 'u1',
      content: 'x',
      visibility: 'public',
      post_code: 'c',
      created_at: created,
      updated_at: created,
      author: testAuthor,
      likes_count: 0,
      comments_count: 0,
      hashtags: [],
      media: [
        {
          media_id: 'm1',
          type: 'image/png',
          path: 'media/u1/m1.png',
        },
      ],
    };
    repo.findPublicFeedPaginated.mockResolvedValue({
      rows: [feedRow],
      total: 1,
    });
    const result = await service.getFeed({ limit: 5, offset: 10 });
    expect(repo.findPublicFeedPaginated).toHaveBeenCalledWith(5, 10);
    expect(s3.publicUrlForKey).toHaveBeenCalledWith('media/u1/m1.png');
    expect(result.items[0].media[0].url).toBe('http://base/media/u1/m1.png');
  });

  it('getFeedByHashtag delegates with normalized tag', async () => {
    repo.findPublicFeedByHashtagPaginated.mockResolvedValue({
      rows: [],
      total: 0,
    });
    await service.getFeedByHashtag('Travel', { limit: 10, offset: 2 });
    expect(repo.findPublicFeedByHashtagPaginated).toHaveBeenCalledWith(
      'travel',
      10,
      2,
    );
  });

  it('getFeedByHashtag rejects invalid segment', async () => {
    await expect(
      service.getFeedByHashtag('bad-tag!', {}),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.findPublicFeedByHashtagPaginated).not.toHaveBeenCalled();
  });

  it('getPostById maps visible post', async () => {
    const created = new Date();
    const feedRow: PostFeedRow = {
      post_id: 'p1',
      user_id: 'u1',
      content: 'x',
      visibility: 'public',
      post_code: 'c',
      created_at: created,
      updated_at: created,
      author: testAuthor,
      likes_count: 1,
      comments_count: 2,
      hashtags: [],
      media: [],
    };
    repo.findPostWithMediaById.mockResolvedValue(feedRow);
    const result = await service.getPostById('p1', null);
    expect(result.likes_count).toBe(1);
    expect(result.comments_count).toBe(2);
    expect(repo.findPostWithMediaById).toHaveBeenCalledWith('p1');
  });

  it('getPostById throws when missing', async () => {
    repo.findPostWithMediaById.mockResolvedValue(null);
    await expect(service.getPostById('p1', null)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('getPostById throws when viewer is blocked by author', async () => {
    const created = new Date();
    const feedRow: PostFeedRow = {
      post_id: 'p1',
      user_id: 'author',
      content: 'x',
      visibility: 'public',
      post_code: 'c',
      created_at: created,
      updated_at: created,
      author: testAuthor,
      likes_count: 0,
      comments_count: 0,
      hashtags: [],
      media: [],
    };
    repo.findPostWithMediaById.mockResolvedValue(feedRow);
    userBlocks.isEitherUserBlockingOther.mockResolvedValue(true);
    await expect(service.getPostById('p1', 'viewer')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(userBlocks.isEitherUserBlockingOther).toHaveBeenCalledWith({
      userIdA: 'viewer',
      userIdB: 'author',
    });
  });

  it('getPostById throws when private and viewer is not author', async () => {
    const created = new Date();
    const feedRow: PostFeedRow = {
      post_id: 'p1',
      user_id: 'author',
      content: 'x',
      visibility: 'private',
      post_code: 'c',
      created_at: created,
      updated_at: created,
      author: testAuthor,
      likes_count: 0,
      comments_count: 0,
      hashtags: [],
      media: [],
    };
    repo.findPostWithMediaById.mockResolvedValue(feedRow);
    await expect(service.getPostById('p1', 'other')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('searchPosts uses repository results', async () => {
    const created = new Date();
    const feedRow: PostFeedRow = {
      post_id: 'p1',
      user_id: 'u1',
      content: 'hello',
      visibility: 'public',
      post_code: 'c',
      created_at: created,
      updated_at: created,
      author: testAuthor,
      likes_count: 0,
      comments_count: 0,
      hashtags: [],
      media: [],
    };
    repo.findPostsSearchPaginated.mockResolvedValue({
      rows: [feedRow],
      total: 1,
    });
    const result = await service.searchPosts({ q: 'hel' }, null);
    expect(repo.findPostsSearchPaginated).toHaveBeenCalledWith({
      viewerUserId: null,
      q: 'hel',
      authorUserId: null,
      visibilityFilter: null,
      sort: PostsSearchSort.RELEVANCE,
      limit: 20,
      offset: 0,
    });
    expect(result.total).toBe(1);
    expect(result.items[0].content).toBe('hello');
  });
});
