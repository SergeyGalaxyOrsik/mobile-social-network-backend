import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CommentLikesRepository } from './comment-likes.repository';
import { PostCommentsRepository } from './post-comments.repository';
import { PostReactionsRepository } from './post-reactions.repository';
import { SocialGraphRepository } from '../social/social-graph.repository';
import { PostsRepository } from './posts.repository';
import { PostsEngagementService } from './posts-engagement.service';

describe('PostsEngagementService', () => {
  let service: PostsEngagementService;
  let posts: { findPostSummaryById: jest.Mock };
  let reactions: { addReaction: jest.Mock; removeReaction: jest.Mock };
  let comments: {
    addComment: jest.Mock;
    findCommentById: jest.Mock;
    deleteOwnComment: jest.Mock;
    findCommentsByPostPaginated: jest.Mock;
  };
  let commentLikes: { addLike: jest.Mock; removeLike: jest.Mock };
  let socialGraph: { findViewerToAuthorRelation: jest.Mock };

  beforeEach(async () => {
    posts = { findPostSummaryById: jest.fn() };
    reactions = { addReaction: jest.fn(), removeReaction: jest.fn() };
    comments = {
      addComment: jest.fn(),
      findCommentById: jest.fn(),
      deleteOwnComment: jest.fn(),
      findCommentsByPostPaginated: jest.fn(),
    };
    commentLikes = { addLike: jest.fn(), removeLike: jest.fn() };
    socialGraph = {
      findViewerToAuthorRelation: jest
        .fn()
        .mockResolvedValue({ isFollower: false, isFriend: false }),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PostsEngagementService,
        { provide: PostsRepository, useValue: posts },
        { provide: PostReactionsRepository, useValue: reactions },
        { provide: PostCommentsRepository, useValue: comments },
        { provide: CommentLikesRepository, useValue: commentLikes },
        { provide: SocialGraphRepository, useValue: socialGraph },
      ],
    }).compile();
    service = module.get(PostsEngagementService);
  });

  it('addPostReaction adds like on public post', async () => {
    posts.findPostSummaryById.mockResolvedValue({
      post_id: 'p1',
      user_id: 'a',
      visibility: 'public',
    });
    await service.addPostReaction({
      userId: 'u1',
      postId: 'p1',
      reactionType: 'like',
    });
    expect(reactions.addReaction).toHaveBeenCalledWith({
      userId: 'u1',
      postId: 'p1',
      reactionType: 'like',
    });
  });

  it('addPostReaction throws BadRequest when reaction type is invalid', async () => {
    await expect(
      service.addPostReaction({
        userId: 'u1',
        postId: 'p1',
        reactionType: 'unknown',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(posts.findPostSummaryById).not.toHaveBeenCalled();
    expect(reactions.addReaction).not.toHaveBeenCalled();
  });

  it('addPostReaction throws when post missing', async () => {
    posts.findPostSummaryById.mockResolvedValue(null);
    await expect(
      service.addPostReaction({
        userId: 'u1',
        postId: 'p1',
        reactionType: 'like',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(reactions.addReaction).not.toHaveBeenCalled();
  });

  it('removePostReaction throws when no row deleted', async () => {
    posts.findPostSummaryById.mockResolvedValue({
      post_id: 'p1',
      user_id: 'a',
      visibility: 'public',
    });
    reactions.removeReaction.mockResolvedValue(0);
    await expect(
      service.removePostReaction({
        userId: 'u1',
        postId: 'p1',
        reactionType: 'like',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('likeComment verifies comment belongs to post', async () => {
    posts.findPostSummaryById.mockResolvedValue({
      post_id: 'p1',
      user_id: 'a',
      visibility: 'public',
    });
    comments.findCommentById.mockResolvedValue({
      comment_id: 'c1',
      post_id: 'p2',
      user_id: 'u2',
      content: 'x',
      created_at: new Date(),
      updated_at: new Date(),
    });
    await expect(
      service.likeComment({
        userId: 'u1',
        postId: 'p1',
        commentId: 'c1',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(commentLikes.addLike).not.toHaveBeenCalled();
  });

  it('likeComment adds like when comment matches post', async () => {
    posts.findPostSummaryById.mockResolvedValue({
      post_id: 'p1',
      user_id: 'a',
      visibility: 'public',
    });
    comments.findCommentById.mockResolvedValue({
      comment_id: 'c1',
      post_id: 'p1',
      user_id: 'u2',
      content: 'x',
      created_at: new Date(),
      updated_at: new Date(),
    });
    await service.likeComment({
      userId: 'u1',
      postId: 'p1',
      commentId: 'c1',
    });
    expect(commentLikes.addLike).toHaveBeenCalledWith({
      userId: 'u1',
      commentId: 'c1',
    });
  });
});
