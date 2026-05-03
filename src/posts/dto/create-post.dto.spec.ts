import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreatePostDto } from './create-post.dto';

describe('CreatePostDto', () => {
  it('passes with content only', async () => {
    const dto = plainToInstance(CreatePostDto, { content: 'Hello' });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('fails on invalid visibility', async () => {
    const dto = plainToInstance(CreatePostDto, {
      content: 'x',
      visibility: 'secret',
    });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
  });

  it('accepts optional visibility', async () => {
    const dto = plainToInstance(CreatePostDto, {
      content: 'x',
      visibility: 'private',
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });
});
