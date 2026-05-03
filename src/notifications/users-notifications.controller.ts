import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBadRequestResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  ErrorExamples,
  jsonErrorContent,
} from '../common/swagger/error-examples';
import { NotificationPreferencesResponseDto } from './dto/notification-preferences-response.dto';
import { NotificationsListQueryDto } from './dto/notifications-list-query.dto';
import { NotificationsListResponseDto } from './dto/notifications-list-response.dto';
import { UpdateNotificationPreferencesDto } from './dto/update-notification-preferences.dto';
import { InAppNotificationsService } from './in-app-notifications.service';

@ApiTags('notifications')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersNotificationsController {
  constructor(private readonly inApp: InAppNotificationsService) {}

  @Get('me/notifications/admin/test')
  @ApiOperation({ summary: 'Smoke test for notifications module' })
  @ApiOkResponse({ schema: { example: { ok: true } } })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public adminTest(): { ok: boolean } {
    return { ok: true };
  }

  @Get('me/notifications')
  @ApiOperation({ summary: 'List in-app notifications for the current user' })
  @ApiOkResponse({ type: NotificationsListResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public listMine(
    @CurrentUser() user: AuthUser,
    @Query() query: NotificationsListQueryDto,
  ): Promise<NotificationsListResponseDto> {
    return this.inApp.listMine(user.userId, query);
  }

  @Patch('me/notifications/read-all')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Mark all notifications as read for the current user',
  })
  @ApiNoContentResponse({ description: 'Updated' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async markAllRead(@CurrentUser() user: AuthUser): Promise<void> {
    await this.inApp.markAllRead(user.userId);
  }

  @Patch('me/notifications/:notificationId/read')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark a single notification as read' })
  @ApiNoContentResponse({ description: 'Updated' })
  @ApiNotFoundResponse({ description: 'Notification not found' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async markOneRead(
    @CurrentUser() user: AuthUser,
    @Param('notificationId', ParseUUIDPipe) notificationId: string,
  ): Promise<void> {
    await this.inApp.markRead(user.userId, notificationId);
  }

  @Get('me/notification-preferences')
  @ApiOperation({
    summary:
      'List effective notification channel preferences (merged with defaults)',
  })
  @ApiOkResponse({ type: NotificationPreferencesResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public getPreferences(
    @CurrentUser() user: AuthUser,
  ): Promise<NotificationPreferencesResponseDto> {
    return this.inApp.getPreferences(user.userId);
  }

  @Patch('me/notification-preferences')
  @ApiOperation({ summary: 'Upsert per-type notification channel preferences' })
  @ApiOkResponse({ type: NotificationPreferencesResponseDto })
  @ApiBadRequestResponse({
    description: 'Invalid payload',
    content: jsonErrorContent({
      validation: ErrorExamples.badRequestValidation,
      unknownField: ErrorExamples.badRequestWhitelist,
    }),
  })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public patchPreferences(
    @CurrentUser() user: AuthUser,
    @Body() body: UpdateNotificationPreferencesDto,
  ): Promise<NotificationPreferencesResponseDto> {
    return this.inApp.updatePreferences(user.userId, body);
  }
}
