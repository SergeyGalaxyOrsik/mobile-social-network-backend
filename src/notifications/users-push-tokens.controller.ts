import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  ErrorExamples,
  jsonErrorContent,
} from '../common/swagger/error-examples';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RegisterPushTokenDto } from './dto/register-push-token.dto';
import { PushTokenRepository } from './push-token.repository';

@ApiTags('users')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersPushTokensController {
  constructor(private readonly pushTokens: PushTokenRepository) {}

  @Post('me/push-tokens')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Register or update FCM device token for the current user',
  })
  @ApiNoContentResponse({ description: 'Token saved' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async registerPushToken(
    @CurrentUser() user: AuthUser,
    @Body() body: RegisterPushTokenDto,
  ): Promise<void> {
    await this.pushTokens.upsertToken({
      userId: user.userId,
      fcmToken: body.fcm_token,
      platform: body.platform ?? null,
    });
  }

  @Delete('me/push-tokens')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove FCM device token (e.g. on logout)' })
  @ApiNoContentResponse({
    description: 'Token removed if it belonged to the current user',
  })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async deletePushToken(
    @CurrentUser() user: AuthUser,
    @Body() body: RegisterPushTokenDto,
  ): Promise<void> {
    await this.pushTokens.deleteToken({
      userId: user.userId,
      fcmToken: body.fcm_token,
    });
  }
}
