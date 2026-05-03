import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { Pool, PoolClient } from 'pg';
import type { UserPreferencesRow } from './domain/user-preferences.types';
import type { UpdateUserPreferencesDto } from './dto/update-user-preferences.dto';

type PreferencesQueryRow = {
  theme: string;
  language: string;
  timezone: string;
  profile_visibility: string;
  posts_visibility: string;
  messages_allowed: string;
  city_id: string | null;
  user_settings_updated_at: Date;
  privacy_settings_updated_at: Date;
};

@Injectable()
export class UserSettingsRepository {
  constructor(
    @Inject('PG_POOL')
    private readonly pool: Pool,
  ) {}

  /**
   * Returns `privacy_settings.messages_allowed` or `everyone` when the row is missing.
   */
  public async findMessagesAllowedByUserId(userId: string): Promise<string> {
    const result = await this.pool.query<{ messages_allowed: string }>(
      `SELECT messages_allowed FROM privacy_settings WHERE user_id = $1::uuid`,
      [userId],
    );
    return result.rows[0]?.messages_allowed ?? 'everyone';
  }

  /**
   * Ensures default rows exist, then loads joined preferences (self-heal for legacy DBs).
   */
  async loadPreferencesWithEnsure(userId: string): Promise<UserPreferencesRow> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.ensureDefaultRows(client, userId);
      const row = await this.selectJoined(client, userId);
      await client.query('COMMIT');
      return this.mapRow(row);
    } catch (err) {
      await this.safeRollback(client);
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Applies a partial patch to `user_settings`, `privacy_settings`, and optional `profiles.city_id`.
   */
  async updatePreferences(
    userId: string,
    patch: UpdateUserPreferencesDto,
  ): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.ensureDefaultRows(client, userId);
      if (patch.theme !== undefined) {
        const resolved = await client.query<{ theme_id: number }>(
          `SELECT theme_id FROM themes WHERE code = $1`,
          [patch.theme],
        );
        if (resolved.rowCount === 0) {
          throw new BadRequestException('Unknown theme code');
        }
        await client.query(
          `
          UPDATE user_settings
          SET theme_id = $1, updated_at = NOW()
          WHERE user_id = $2::uuid
          `,
          [resolved.rows[0].theme_id, userId],
        );
      }
      if (patch.language !== undefined) {
        const resolved = await client.query<{ language_id: number }>(
          `SELECT language_id FROM languages WHERE code = $1`,
          [patch.language],
        );
        if (resolved.rowCount === 0) {
          throw new BadRequestException('Unknown language code');
        }
        await client.query(
          `
          UPDATE user_settings
          SET language_id = $1, updated_at = NOW()
          WHERE user_id = $2::uuid
          `,
          [resolved.rows[0].language_id, userId],
        );
      }
      if (patch.timezone !== undefined) {
        await client.query(
          `
          UPDATE user_settings
          SET timezone = $1, updated_at = NOW()
          WHERE user_id = $2::uuid
          `,
          [patch.timezone, userId],
        );
      }
      if (patch.cityId !== undefined) {
        if (patch.cityId === null) {
          await client.query(
            `UPDATE profiles SET city_id = NULL WHERE user_id = $1::uuid`,
            [userId],
          );
        } else {
          const city = await client.query(`SELECT 1 FROM cities WHERE city_id = $1`, [
            patch.cityId,
          ]);
          if (city.rowCount === 0) {
            throw new BadRequestException('Unknown city id');
          }
          await client.query(
            `UPDATE profiles SET city_id = $1 WHERE user_id = $2::uuid`,
            [patch.cityId, userId],
          );
        }
      }
      const privCols: string[] = [];
      const privVals: unknown[] = [];
      let q = 1;
      if (patch.profileVisibility !== undefined) {
        privCols.push(`profile_visibility = $${q}`);
        privVals.push(patch.profileVisibility);
        q += 1;
      }
      if (patch.postsVisibility !== undefined) {
        privCols.push(`posts_visibility = $${q}`);
        privVals.push(patch.postsVisibility);
        q += 1;
      }
      if (patch.messagesAllowed !== undefined) {
        privCols.push(`messages_allowed = $${q}`);
        privVals.push(patch.messagesAllowed);
        q += 1;
      }
      if (privCols.length > 0) {
        privCols.push('updated_at = NOW()');
        await client.query(
          `UPDATE privacy_settings SET ${privCols.join(', ')} WHERE user_id = $${q}::uuid`,
          [...privVals, userId],
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await this.safeRollback(client);
      throw err;
    } finally {
      client.release();
    }
  }

  private async ensureDefaultRows(
    client: PoolClient,
    userId: string,
  ): Promise<void> {
    await client.query(
      `
      INSERT INTO user_settings (user_id, theme_id, language_id)
      SELECT $1::uuid, t.theme_id, l.language_id
      FROM themes t
      CROSS JOIN languages l
      WHERE t.code = 'system' AND l.code = 'en'
      LIMIT 1
      ON CONFLICT (user_id) DO NOTHING
      `,
      [userId],
    );
    await client.query(
      `INSERT INTO privacy_settings (user_id) VALUES ($1::uuid) ON CONFLICT (user_id) DO NOTHING`,
      [userId],
    );
  }

  private async selectJoined(
    client: PoolClient,
    userId: string,
  ): Promise<PreferencesQueryRow> {
    const result = await client.query<PreferencesQueryRow>(
      `
      SELECT
        th.code AS theme,
        lang.code AS language,
        us.timezone,
        ps.profile_visibility,
        ps.posts_visibility,
        ps.messages_allowed,
        p.city_id::text AS city_id,
        us.updated_at AS user_settings_updated_at,
        ps.updated_at AS privacy_settings_updated_at
      FROM user_settings us
      INNER JOIN privacy_settings ps ON ps.user_id = us.user_id
      INNER JOIN themes th ON th.theme_id = us.theme_id
      INNER JOIN languages lang ON lang.language_id = us.language_id
      INNER JOIN profiles p ON p.user_id = us.user_id
      WHERE us.user_id = $1::uuid
      `,
      [userId],
    );
    const row = result.rows[0];
    if (!row) {
      throw new Error('User preferences row missing after ensure');
    }
    return row;
  }

  private mapRow(row: PreferencesQueryRow): UserPreferencesRow {
    return {
      theme: row.theme as UserPreferencesRow['theme'],
      language: row.language,
      timezone: row.timezone,
      profileVisibility: row.profile_visibility as UserPreferencesRow['profileVisibility'],
      postsVisibility: row.posts_visibility as UserPreferencesRow['postsVisibility'],
      messagesAllowed: row.messages_allowed as UserPreferencesRow['messagesAllowed'],
      cityId: row.city_id,
      userSettingsUpdatedAt: row.user_settings_updated_at,
      privacySettingsUpdatedAt: row.privacy_settings_updated_at,
    };
  }

  private async safeRollback(client: PoolClient): Promise<void> {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore
    }
  }
}
