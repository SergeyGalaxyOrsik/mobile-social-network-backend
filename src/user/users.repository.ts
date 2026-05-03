import { Inject, Injectable } from '@nestjs/common';
import { Pool } from 'pg';

export type UserListRow = {
  user_id: string;
  email: string;
  created_at: Date;
  username: string | null;
};

export type UserCredentialRow = {
  user_id: string;
  email: string;
  password_hash: string;
};

@Injectable()
export class UsersRepository {
  constructor(
    @Inject('PG_POOL')
    private readonly pool: Pool,
  ) {}

  async findAll(): Promise<UserListRow[]> {
    const result = await this.pool.query<UserListRow>(
      `
      SELECT u.user_id, u.email, u.created_at, p.username
      FROM users u
      LEFT JOIN profiles p ON p.user_id = u.user_id
      ORDER BY u.created_at DESC
      `,
    );
    return result.rows;
  }

  async findByEmail(email: string): Promise<UserCredentialRow | null> {
    const result = await this.pool.query<UserCredentialRow>(
      `
      SELECT user_id, email, password_hash
      FROM users
      WHERE email = $1
      `,
      [email],
    );
    return result.rows[0] ?? null;
  }
}
