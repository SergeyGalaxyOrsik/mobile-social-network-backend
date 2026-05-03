import { Injectable, Logger } from '@nestjs/common';
import { UserSettingsRepository } from '../user-settings/user-settings.repository';
import { NOTIFICATION_TYPE } from './domain/notification-type.constants';
import { FcmClientService } from './fcm-client.service';
import { NotificationsRepository } from './notifications.repository';
import { PushTokenRepository } from './push-token.repository';

/**
 * Delivers pending outbox rows to FCM using `user_push_tokens`, respecting per-type and privacy rules.
 */
@Injectable()
export class NotificationDispatchService {
  private readonly logger = new Logger(NotificationDispatchService.name);

  constructor(
    private readonly fcm: FcmClientService,
    private readonly pushTokens: PushTokenRepository,
    private readonly notificationsRepo: NotificationsRepository,
    private readonly userSettingsRepo: UserSettingsRepository,
  ) {}

  /**
   * Non-blocking entry point after a notification (and outbox row) is committed.
   */
  public scheduleProcess(notificationId: string): void {
    void this.processOutboxFor(notificationId).catch((err: unknown) => {
      this.logger.error(`Outbox dispatch failed for ${notificationId}`, err);
    });
  }

  private buildFcmData(
    typeCode: string,
    payload: Readonly<Record<string, unknown>>,
  ): Record<string, string> {
    const legacyEvent =
      typeCode === NOTIFICATION_TYPE.FRIEND_NEW_POST ? 'friend_post' : typeCode;
    const data: Record<string, string> = {
      schema_version: '1',
      event: legacyEvent,
    };
    for (const [key, value] of Object.entries(payload)) {
      if (value === null || value === undefined) {
        continue;
      }
      if (typeof value === 'string') {
        data[key] = value;
        continue;
      }
      if (typeof value === 'number' || typeof value === 'boolean') {
        data[key] = String(value);
        continue;
      }
      if (typeof value === 'bigint') {
        data[key] = value.toString();
      }
    }
    return data;
  }

  private async processOutboxFor(notificationId: string): Promise<void> {
    const status = await this.notificationsRepo.getOutboxStatus(notificationId);
    if (status !== 'pending') {
      return;
    }
    const row = await this.notificationsRepo.loadForDispatch(notificationId);
    if (!row) {
      await this.notificationsRepo.markOutboxFailed(
        notificationId,
        'Notification row missing',
      );
      return;
    }
    const pushEnabled =
      await this.notificationsRepo.loadEffectivePushPreference({
        userId: row.user_id,
        notificationTypeId: row.notification_type_id,
      });
    if (!pushEnabled) {
      await this.notificationsRepo.markOutboxSent(notificationId);
      return;
    }
    if (row.type_code === NOTIFICATION_TYPE.DIRECT_MESSAGE) {
      const allowed = await this.userSettingsRepo.findMessagesAllowedByUserId(
        row.user_id,
      );
      if (allowed === 'nobody') {
        await this.notificationsRepo.markOutboxSent(notificationId);
        return;
      }
    }
    if (!this.fcm.isReady()) {
      await this.notificationsRepo.markOutboxSent(notificationId);
      return;
    }
    const tokens = await this.pushTokens.findTokensByUserId(row.user_id);
    if (tokens.length === 0) {
      await this.notificationsRepo.markOutboxSent(notificationId);
      return;
    }
    try {
      await this.fcm.sendToTokens({
        tokens: [...tokens],
        title: row.title,
        body: row.body,
        data: this.buildFcmData(row.type_code, row.payload),
      });
      await this.notificationsRepo.markOutboxSent(notificationId);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      this.logger.warn(`FCM dispatch error for ${notificationId}: ${message}`);
      await this.notificationsRepo.markOutboxFailed(notificationId, message);
    }
  }
}
