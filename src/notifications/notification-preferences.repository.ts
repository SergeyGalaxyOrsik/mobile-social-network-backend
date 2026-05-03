import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';
import type { NotificationPreferenceRow } from './domain/in-app-notification.types';

@Injectable()
export class NotificationPreferencesRepository {
  constructor(
    @Inject('PG_POOL')
    private readonly pool: Pool,
  ) {}

  public async listEffectiveForUser(
    userId: string,
  ): Promise<NotificationPreferenceRow[]> {
    const result = await this.pool.query<{
      type_code: string;
      push_enabled: boolean;
      in_app_enabled: boolean;
    }>(
      `
      SELECT
        nt.type_code,
        COALESCE(unp.push_enabled, nt.default_push_enabled) AS push_enabled,
        COALESCE(unp.in_app_enabled, nt.default_in_app_enabled) AS in_app_enabled
      FROM notification_types nt
      LEFT JOIN user_notification_preferences unp
        ON unp.notification_type_id = nt.notification_type_id AND unp.user_id = $1::uuid
      ORDER BY nt.notification_type_id ASC
      `,
      [userId],
    );
    return result.rows.map((r) => ({
      type_code: r.type_code,
      push_enabled: r.push_enabled,
      in_app_enabled: r.in_app_enabled,
    }));
  }

  public async upsertPreference(params: {
    readonly userId: string;
    readonly typeCode: string;
    readonly pushEnabled: boolean;
    readonly inAppEnabled: boolean;
  }): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO user_notification_preferences (
        user_id,
        notification_type_id,
        push_enabled,
        in_app_enabled,
        updated_at
      )
      SELECT $1::uuid, nt.notification_type_id, $3::boolean, $4::boolean, NOW()
      FROM notification_types nt
      WHERE nt.type_code = $2
      ON CONFLICT (user_id, notification_type_id) DO UPDATE SET
        push_enabled = EXCLUDED.push_enabled,
        in_app_enabled = EXCLUDED.in_app_enabled,
        updated_at = NOW()
      `,
      [params.userId, params.typeCode, params.pushEnabled, params.inAppEnabled],
    );
  }
}
