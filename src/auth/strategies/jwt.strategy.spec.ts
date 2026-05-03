import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  it('validate maps JWT payload to AuthUser', () => {
    const config = {
      get: jest.fn().mockReturnValue('secret'),
    } as unknown as ConfigService;
    const strategy = new JwtStrategy(config);
    expect(strategy.validate({ sub: 'user-id', email: 'a@b.com' })).toEqual({
      userId: 'user-id',
      email: 'a@b.com',
    });
  });
});
