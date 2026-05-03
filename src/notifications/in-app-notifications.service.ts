import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { NotificationListRow } from './domain/in-app-notification.types';
import type { NotificationItemResponseDto } from './dto/notification-item-response.dto';
import type { NotificationPreferencesResponseDto } from './dto/notification-preferences-response.dto';
import type { NotificationsListQueryDto } from './dto/notifications-list-query.dto';
import type { NotificationsListResponseDto } from './dto/notifications-list-response.dto';
import type { UpdateNotificationPreferencesDto } from './dto/update-notification-preferences.dto';
import { NotificationPreferencesRepository } from './notification-preferences.repository';
import { NotificationsRepository } from './notifications.repository';

const NOTIFICATIONS_LIMIT_DEFAULT = 20;
const NOTIFICATIONS_LIMIT_MAX = 100;

/**
 * Read models and preference updates for the in-app notification center.
 */
@Injectable()
export class InAppNotificationsService {
  constructor(
    private readonly notificationsRepo: NotificationsRepository,
    private readonly preferencesRepo: NotificationPreferencesRepository,
  ) {}

  public async listMine(
    userId: string,
    query: NotificationsListQueryDto,
  ): Promise<NotificationsListResponseDto> {
    const limit = Math.min(
      query.limit ?? NOTIFICATIONS_LIMIT_DEFAULT,
      NOTIFICATIONS_LIMIT_MAX,
    );
    const offset = query.offset ?? 0;
    const unreadOnly = query.unread_only === true;
    const page = await this.notificationsRepo.listForUser({
      userId,
      limit,
      offset,
      unreadOnly,
    });
    return {
      items: page.rows.map((r) => this.toItemDto(r)),
      total: page.total,
    };
  }

  public async markRead(userId: string, notificationId: string): Promise<void> {
    const updated = await this.notificationsRepo.markRead({
      userId,
      notificationId,
    });
    if (updated === 0) {
      throw new NotFoundException('Notification not found');
    }
  }

  public async markAllRead(userId: string): Promise<void> {
    await this.notificationsRepo.markAllRead(userId);
  }

  public async getPreferences(
    userId: string,
  ): Promise<NotificationPreferencesResponseDto> {
    const rows = await this.preferencesRepo.listEffectiveForUser(userId);
    return {
      items: rows.map((r) => ({
        type_code: r.type_code,
        push_enabled: r.push_enabled,
        in_app_enabled: r.in_app_enabled,
      })),
    };
  }

  public async updatePreferences(
    userId: string,
    dto: UpdateNotificationPreferencesDto,
  ): Promise<NotificationPreferencesResponseDto> {
    const current = await this.preferencesRepo.listEffectiveForUser(userId);
    const byCode = new Map(current.map((r) => [r.type_code, r]));
    for (const item of dto.items) {
      if (
        item.push_enabled === undefined &&
        item.in_app_enabled === undefined
      ) {
        throw new BadRequestException(
          'Each item must set at least one of push_enabled, in_app_enabled',
        );
      }
      const base = byCode.get(item.type_code);
      if (!base) {
        throw new BadRequestException(
          `Unknown notification type_code: ${item.type_code}`,
        );
      }
      const push = item.push_enabled ?? base.push_enabled;
      const inApp = item.in_app_enabled ?? base.in_app_enabled;
      await this.preferencesRepo.upsertPreference({
        userId,
        typeCode: item.type_code,
        pushEnabled: push,
        inAppEnabled: inApp,
      });
      byCode.set(item.type_code, {
        type_code: item.type_code,
        push_enabled: push,
        in_app_enabled: inApp,
      });
    }
    return this.getPreferences(userId);
  }

  private toItemDto(row: NotificationListRow): NotificationItemResponseDto {
    return {
      notification_id: row.notification_id,
      type_code: row.type_code,
      actor_user_id: row.actor_user_id,
      title: row.title,
      body: row.body,
      payload: row.payload,
      read_at: row.read_at?.toISOString() ?? null,
      created_at: row.created_at.toISOString(),
    };
  }
}
