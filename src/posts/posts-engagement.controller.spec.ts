import { Test, TestingModule } from '@nestjs/testing';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { PostsEngagementController } from './posts-engagement.controller';
import { PostsEngagementService } from './posts-engagement.service';

describe('PostsEngagementController', () => {
  let controller: PostsEngagementController;
  const engagement = {
    listComments: jest.fn(),
    createComment: jest.fn(),
    deleteComment: jest.fn(),
    addPostReaction: jest.fn(),
    removePostReaction: jest.fn(),
    likeComment: jest.fn(),
    unlikeComment: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PostsEngagementController],
      providers: [{ provide: PostsEngagementService, useValue: engagement }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(OptionalJwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = module.get(PostsEngagementController);
    jest.clearAllMocks();
  });

  it('listComments passes viewer id when user present', async () => {
    engagement.listComments.mockResolvedValue({ items: [], total: 0 });
    await controller.listComments('p1', {}, { userId: 'u1', email: 'a@b.com' });
    expect(engagement.listComments).toHaveBeenCalledWith({
      postId: 'p1',
      limit: 20,
      offset: 0,
      viewerUserId: 'u1',
    });
  });

  it('createComment delegates to service', async () => {
    const created = new Date();
    engagement.createComment.mockResolvedValue({
      comment_id: 'c1',
      post_id: 'p1',
      user_id: 'u1',
      content: 'hi',
      created_at: created,
      updated_at: created,
      likes_count: 0,
    });
    const result = await controller.createComment(
      'p1',
      { userId: 'u1', email: 'a@b.com' },
      { content: 'hi' },
    );
    expect(engagement.createComment).toHaveBeenCalledWith({
      userId: 'u1',
      postId: 'p1',
      content: 'hi',
    });
    expect(result.content).toBe('hi');
  });
});
