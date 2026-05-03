import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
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
import { UpdateUserPreferencesDto } from './dto/update-user-preferences.dto';
import { UserPreferencesResponseDto } from './dto/user-preferences-response.dto';
import { UserSettingsService } from './user-settings.service';

@ApiTags('user-settings')
@Controller('user/settings')
export class UserSettingsController {
  constructor(private readonly userSettings: UserSettingsService) {}

  @Get('admin/test')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Smoke test for user-settings module' })
  @ApiOkResponse({ schema: { example: { ok: true } } })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  adminTest(): { ok: boolean } {
    return { ok: true };
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Get current user UI and privacy preferences' })
  @ApiOkResponse({ type: UserPreferencesResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  getMine(@CurrentUser() user: AuthUser): Promise<UserPreferencesResponseDto> {
    return this.userSettings.getPreferencesForUser(user.userId);
  }

  @Patch()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Update current user preferences (partial)' })
  @ApiOkResponse({ type: UserPreferencesResponseDto })
  @ApiBadRequestResponse({
    description: 'Невалидные данные',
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
  patchMine(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateUserPreferencesDto,
  ): Promise<UserPreferencesResponseDto> {
    return this.userSettings.updatePreferencesForUser(user.userId, dto);
  }
}
