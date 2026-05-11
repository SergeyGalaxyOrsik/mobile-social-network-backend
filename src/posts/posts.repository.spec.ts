import { Test, TestingModule } from '@nestjs/testing';
import { PostsRepository, type PostRow } from './posts.repository';

describe('PostsRepository', () => {
  let repository: PostsRepository;
  let pool: { query: jest.Mock; connect: jest.Mock };

  beforeEach(async () => {
    pool = { query: jest.fn(), connect: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [PostsRepository, { provide: 'PG_POOL', useValue: pool }],
    }).compile();

    repository = module.get(PostsRepository);
  });

  it('create runs transaction and returns row from create_post', async () => {
    const created = new Date();
    const row: PostRow = {
      post_id: 'p1',
      user_id: 'u1',
      content: 'text',
      visibility: 'public',
      post_code: 'db-generated-code',
      created_at: created,
      updated_at: created,
    };
    const clientQuery = jest.fn();
    const client = { query: clientQuery, release: jest.fn() };
    pool.connect.mockResolvedValue(client);
    clientQuery
      .mockResolvedValueOnce({} as never)
      .mockResolvedValueOnce({
        rows: [{ post_id: row.post_id }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [row], rowCount: 1 })
      .mockResolvedValueOnce({} as never);
    const result = await repository.create('u1', 'text', 'public');
    expect(result).toEqual(row);
    expect(pool.connect).toHaveBeenCalled();
    expect(clientQuery).toHaveBeenNthCalledWith(1, 'BEGIN');
    expect(clientQuery).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('create_post'),
      ['u1', 'text', 'public', []],
    );
    expect(clientQuery).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('FROM posts'),
      [row.post_id],
    );
    expect(clientQuery).toHaveBeenNthCalledWith(4, 'COMMIT');
    expect(client.release).toHaveBeenCalled();
  });

  it('findPublicFeedPaginated returns rows and total', async () => {
    const created = new Date();
    const row = {
      post_id: 'p1',
      user_id: 'u1',
      content: 'hello',
      visibility: 'public',
      post_code: 'code',
      created_at: created,
      updated_at: created,
      author_username: 'alice',
      author_bio: 'bio',
      author_avatar_id: null,
      author_avatar_path: null,
      media: [],
      likes_count: '0',
      comments_count: '0',
      hashtags: [],
    };
    const expectedFeedRow = {
      post_id: 'p1',
      user_id: 'u1',
      content: 'hello',
      visibility: 'public',
      post_code: 'code',
      created_at: created,
      updated_at: created,
      author: {
        username: 'alice',
        bio: 'bio',
        avatar_id: null,
        avatar_path: null,
      },
      media: [],
      likes_count: 0,
      comments_count: 0,
      hashtags: [],
    };
    pool.query
      .mockResolvedValueOnce({ rows: [{ count: '2' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [row], rowCount: 1 });
    const result = await repository.findPublicFeedPaginated(10, 5);
    expect(result).toEqual({ rows: [expectedFeedRow], total: 2 });
    expect(pool.query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('COUNT(*)'),
    );
    expect(pool.query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('FROM posts'),
      [10, 5],
    );
  });

  it('findPostsForProfilePaginated passes profile viewer and pagination', async () => {
    pool.query
      .mockResolvedValueOnce({ rows: [{ count: '0' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const result = await repository.findPostsForProfilePaginated(
      'profile-uuid',
      'viewer-uuid',
      10,
      0,
    );
    expect(result).toEqual({ rows: [], total: 0 });
    expect(pool.query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('COUNT(*)'),
      ['profile-uuid', 'viewer-uuid'],
    );
    expect(pool.query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('FROM posts'),
      ['profile-uuid', 'viewer-uuid', 10, 0],
    );
  });
});
