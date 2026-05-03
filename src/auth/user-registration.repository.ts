import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import type { PoolClient } from 'pg';

/**
 * Persists atomic user onboarding rows inside a caller-owned transaction.
 */
@Injectable()
export class UserRegistrationRepository {
  public async assertEmailAndUsernameFree(
    client: PoolClient,
    email: string,
    username: string,
  ): Promise<void> {
    const emailTaken = await client.query(`SELECT 1 FROM users WHERE email = $1`, [
      email,
    ]);
    if (emailTaken.rowCount && emailTaken.rowCount > 0) {
      throw new ConflictException('Email already registered');
    }
    const usernameTaken = await client.query(
      `SELECT 1 FROM profiles WHERE username = $1`,
      [username],
    );
    if (usernameTaken.rowCount && usernameTaken.rowCount > 0) {
      throw new ConflictException('Username already taken');
    }
  }

  public async insertUser(
    client: PoolClient,
    email: string,
    passwordHash: string,
  ): Promise<string> {
    const userRow = await client.query<{ user_id: string }>(
      `
      INSERT INTO users (email, password_hash, status_id)
      VALUES ($1, $2, 1)
      RETURNING user_id
      `,
      [email, passwordHash],
    );
    const userId = userRow.rows[0]?.user_id;
    if (!userId) {
      throw new Error('insertUser: missing user_id');
    }
    return userId;
  }

  public async insertAvatarMedia(params: {
    readonly client: PoolClient;
    readonly userId: string;
    readonly objectKey: string;
    readonly sizeBytes: number;
  }): Promise<string> {
    const mediaRow = await params.client.query<{ media_id: string }>(
      `
      INSERT INTO media_files (user_id, type, path, size)
      VALUES ($1, $2, $3, $4)
      RETURNING media_id
      `,
      [params.userId, 'image/png', params.objectKey, params.sizeBytes],
    );
    const mediaId = mediaRow.rows[0]?.media_id;
    if (!mediaId) {
      throw new Error('insertAvatarMedia: missing media_id');
    }
    return mediaId;
  }

  public async insertProfile(
    client: PoolClient,
    userId: string,
    username: string,
    avatarMediaId: string,
  ): Promise<void> {
    await client.query(
      `
      INSERT INTO profiles (user_id, username, avatar_id)
      VALUES ($1, $2, $3)
      `,
      [userId, username, avatarMediaId],
    );
  }

  public async insertDefaultUserSettings(
    client: PoolClient,
    userId: string,
  ): Promise<void> {
    const inserted = await client.query(
      `
      INSERT INTO user_settings (user_id, theme_id, language_id)
      SELECT $1::uuid, t.theme_id, l.language_id
      FROM themes t
      CROSS JOIN languages l
      WHERE t.code = 'system' AND l.code = 'en'
      LIMIT 1
      `,
      [userId],
    );
    if (!inserted.rowCount || inserted.rowCount < 1) {
      throw new InternalServerErrorException(
        'Registration failed: themes/languages reference data missing',
      );
    }
  }

  public async insertPrivacySettings(
    client: PoolClient,
    userId: string,
  ): Promise<void> {
    await client.query(`INSERT INTO privacy_settings (user_id) VALUES ($1)`, [
      userId,
    ]);
  }

  public async insertDefaultUserRole(
    client: PoolClient,
    userId: string,
  ): Promise<void> {
    await client.query(
      `INSERT INTO user_roles (user_id, role_id) VALUES ($1, 1)`,
      [userId],
    );
  }
}
