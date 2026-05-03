import { Test, TestingModule } from '@nestjs/testing';
import { SocialGraphRepository } from './social-graph.repository';

describe('SocialGraphRepository', () => {
  let repository: SocialGraphRepository;
  let pool: { query: jest.Mock; connect: jest.Mock };

  beforeEach(async () => {
    pool = { query: jest.fn(), connect: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SocialGraphRepository,
        { provide: 'PG_POOL', useValue: pool },
      ],
    }).compile();
    repository = module.get(SocialGraphRepository);
  });

  it('declineFriendRequest inserts follow from requester to recipient', async () => {
    const clientQuery = jest
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ requester_id: 'requester-uuid' }],
      })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rows: [] });
    const client = { query: clientQuery, release: jest.fn() };
    pool.connect.mockResolvedValue(client);
    const outcome = await repository.declineFriendRequest({
      recipientId: 'recipient-uuid',
      requestId: 'request-uuid',
    });
    expect(outcome).toBe('ok');
    expect(clientQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO follows'),
      ['requester-uuid', 'recipient-uuid'],
    );
    expect(client.release).toHaveBeenCalled();
  });

  it('declineFriendRequest returns not_found when no pending row', async () => {
    const clientQuery = jest
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });
    const client = { query: clientQuery, release: jest.fn() };
    pool.connect.mockResolvedValue(client);
    const outcome = await repository.declineFriendRequest({
      recipientId: 'recipient-uuid',
      requestId: 'request-uuid',
    });
    expect(outcome).toBe('not_found');
  });
});
