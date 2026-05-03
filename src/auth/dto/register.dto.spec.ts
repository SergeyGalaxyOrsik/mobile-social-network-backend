import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterDto } from './register.dto';

describe('RegisterDto', () => {
  it('passes with valid data', async () => {
    const dto = plainToInstance(RegisterDto, {
      email: 'user@example.com',
      password: 'password12',
      username: 'nick',
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('fails on invalid email', async () => {
    const dto = plainToInstance(RegisterDto, {
      email: 'not-email',
      password: 'password12',
      username: 'nick',
    });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
  });

  it('fails when password too short', async () => {
    const dto = plainToInstance(RegisterDto, {
      email: 'a@b.com',
      password: 'short',
      username: 'nick',
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'password')).toBe(true);
  });
});
