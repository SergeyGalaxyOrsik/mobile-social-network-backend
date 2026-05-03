import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { FeedQueryDto } from './feed-query.dto';

describe('FeedQueryDto', () => {
  it('passes with empty object', async () => {
    const dto = plainToInstance(FeedQueryDto, {});
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('passes with limit and offset', async () => {
    const dto = plainToInstance(FeedQueryDto, { limit: 50, offset: 5 });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('fails when limit exceeds maximum', async () => {
    const dto = plainToInstance(FeedQueryDto, { limit: 101 });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
  });

  it('fails when offset is negative', async () => {
    const dto = plainToInstance(FeedQueryDto, { offset: -1 });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
  });
});
