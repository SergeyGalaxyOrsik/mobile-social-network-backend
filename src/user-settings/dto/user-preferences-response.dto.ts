import { ApiProperty } from '@nestjs/swagger';
import {
  MESSAGES_ALLOWED_VALUES,
  USER_LANGUAGE_CODES,
  USER_THEME_VALUES,
  VISIBILITY_VALUES,
} from '../domain/user-preferences.constants';

export class UserPreferencesResponseDto {
  @ApiProperty({ enum: USER_THEME_VALUES, example: 'system' })
  theme!: string;

  @ApiProperty({ enum: USER_LANGUAGE_CODES, example: 'en' })
  language!: string;

  @ApiProperty({ example: 'UTC' })
  timezone!: string;

  @ApiProperty({ enum: VISIBILITY_VALUES, example: 'public' })
  profileVisibility!: string;

  @ApiProperty({ enum: VISIBILITY_VALUES, example: 'public' })
  postsVisibility!: string;

  @ApiProperty({ enum: MESSAGES_ALLOWED_VALUES, example: 'everyone' })
  messagesAllowed!: string;

  @ApiProperty({
    nullable: true,
    example: '4',
    description: 'City id from reference catalog when set on profile',
  })
  cityId!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  userSettingsUpdatedAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  privacySettingsUpdatedAt!: string;
}
