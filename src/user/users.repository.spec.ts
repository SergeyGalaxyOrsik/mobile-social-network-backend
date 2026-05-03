import { Test, TestingModule } from '@nestjs/testing';
import { UsersRepository, type UserListRow } from './users.repository';

describe('UsersRepository', () => {
  let repository: UsersRepository;
  let pool: { query: jest.Mock };

  beforeEach(async () => {
    pool = { query: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [UsersRepository, { provide: 'PG_POOL', useValue: pool }],
    }).compile();

    repository = module.get(UsersRepository);
  });

  it('findAll returns rows', async () => {
    const rows: UserListRow[] = [
      {
        user_id: 'u1',
        email: 'a@b.com',
        created_at: new Date(),
        username: 'n',
      },
    ];
    pool.query.mockResolvedValue({ rows, rowCount: 1 });

    await expect(repository.findAll()).resolves.toEqual(rows);
  });

  it('findByEmail returns first row or null', async () => {
    pool.query.mockResolvedValue({
      rows: [{ user_id: 'u1', email: 'a@b.com', password_hash: 'h' }],
      rowCount: 1,
    });
    await expect(repository.findByEmail('a@b.com')).resolves.toEqual({
      user_id: 'u1',
      email: 'a@b.com',
      password_hash: 'h',
    });

    pool.query.mockResolvedValue({ rows: [], rowCount: 0 });
    await expect(repository.findByEmail('x@y.com')).resolves.toBeNull();
  });
});
