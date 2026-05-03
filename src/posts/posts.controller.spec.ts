import { Test, TestingModule } from '@nestjs/testing';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';

describe('PostsController', () => {
  let controller: PostsController;
  const posts = {
    create: jest.fn(),
    getFeed: jest.fn(),
    getFeedByHashtag: jest.fn(),
    searchPosts: jest.fn(),
    getPostById: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PostsController],
      providers: [{ provide: PostsService, useValue: posts }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(OptionalJwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get(PostsController);
    jest.clearAllMocks();
  });

  it('create delegates to PostsService with user id', async () => {
    const row = {
      post_id: 'p1',
      user_id: 'u1',
      content: 'hi',
      visibility: 'public',
      post_code: 'c',
      created_at: new Date(),
      updated_at: new Date(),
    };
    posts.create.mockResolvedValue(row);

    const result = await controller.create(
      { userId: 'u1', email: 'a@b.com' },
      { content: 'hi' },
    );
    expect(posts.create).toHaveBeenCalledWith('u1', { content: 'hi' });
    expect(result).toEqual(row);
  });

  it('getFeed delegates to PostsService', async () => {
    const payload = { items: [], total: 0 };
    posts.getFeed.mockResolvedValue(payload);
    const result = await controller.getFeed({ limit: 10, offset: 0 });
    expect(posts.getFeed).toHaveBeenCalledWith({ limit: 10, offset: 0 });
    expect(result).toEqual(payload);
  });

  it('searchPosts delegates to PostsService with viewer id', async () => {
    const payload = { items: [], total: 0 };
    posts.searchPosts.mockResolvedValue(payload);
    const result = await controller.searchPosts(
      { q: 'hi' },
      { userId: 'u1', email: 'a@b.com' },
    );
    expect(posts.searchPosts).toHaveBeenCalledWith({ q: 'hi' }, 'u1');
    expect(result).toEqual(payload);
  });

  it('getFeedByHashtag delegates to PostsService', async () => {
    const payload = { items: [], total: 0 };
    posts.getFeedByHashtag.mockResolvedValue(payload);
    const result = await controller.getFeedByHashtag('travel', {
      limit: 5,
      offset: 1,
    });
    expect(posts.getFeedByHashtag).toHaveBeenCalledWith('travel', {
      limit: 5,
      offset: 1,
    });
    expect(result).toEqual(payload);
  });

  it('getPostById delegates with optional user', async () => {
    const dto = {
      post_id: 'p1',
      user_id: 'u1',
      content: 'x',
      visibility: 'public',
      post_code: 'c',
      created_at: new Date(),
      updated_at: new Date(),
      likes_count: 0,
      comments_count: 0,
      hashtags: [],
      media: [],
    };
    posts.getPostById.mockResolvedValue(dto);
    const result = await controller.getPostById('p1', undefined);
    expect(posts.getPostById).toHaveBeenCalledWith('p1', null);
    expect(result).toEqual(dto);
  });
});
