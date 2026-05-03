import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { UserSettingsModule } from '../user-settings/user-settings.module';
import { FcmClientService } from './fcm-client.service';
import { InAppNotificationsService } from './in-app-notifications.service';
import { NotificationComposerService } from './notification-composer.service';
import { NotificationDispatchService } from './notification-dispatch.service';
import { NotificationPreferencesRepository } from './notification-preferences.repository';
import { NotificationsRepository } from './notifications.repository';
import { PushTokenRepository } from './push-token.repository';
import { UsersNotificationsController } from './users-notifications.controller';
import { UsersPushTokensController } from './users-push-tokens.controller';

@Module({
  imports: [DatabaseModule, AuthModule, UserSettingsModule],
  controllers: [UsersPushTokensController, UsersNotificationsController],
  providers: [
    PushTokenRepository,
    FcmClientService,
    NotificationDispatchService,
    NotificationComposerService,
    NotificationsRepository,
    NotificationPreferencesRepository,
    InAppNotificationsService,
  ],
  exports: [NotificationComposerService, PushTokenRepository],
})
export class NotificationsModule {}
