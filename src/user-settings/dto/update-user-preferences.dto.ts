import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  MESSAGES_ALLOWED_VALUES,
  USER_LANGUAGE_CODES,
  USER_THEME_VALUES,
  VISIBILITY_VALUES,
} from '../domain/user-preferences.constants';

export class UpdateUserPreferencesDto {
  @ApiPropertyOptional({ enum: USER_THEME_VALUES })
  @IsOptional()
  @IsString()
  @IsIn(USER_THEME_VALUES)
  theme?: (typeof USER_THEME_VALUES)[number];

  @ApiPropertyOptional({ enum: USER_LANGUAGE_CODES, example: 'en' })
  @IsOptional()
  @IsString()
  @IsIn(USER_LANGUAGE_CODES)
  language?: string;

  @ApiPropertyOptional({ example: 'Europe/Moscow', maxLength: 128 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  timezone?: string;

  @ApiPropertyOptional({ enum: VISIBILITY_VALUES })
  @IsOptional()
  @IsString()
  @IsIn(VISIBILITY_VALUES)
  profileVisibility?: (typeof VISIBILITY_VALUES)[number];

  @ApiPropertyOptional({ enum: VISIBILITY_VALUES })
  @IsOptional()
  @IsString()
  @IsIn(VISIBILITY_VALUES)
  postsVisibility?: (typeof VISIBILITY_VALUES)[number];

  @ApiPropertyOptional({ enum: MESSAGES_ALLOWED_VALUES })
  @IsOptional()
  @IsString()
  @IsIn(MESSAGES_ALLOWED_VALUES)
  messagesAllowed?: (typeof MESSAGES_ALLOWED_VALUES)[number];

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Optional home city (`profiles.city_id`). Omit to leave unchanged; send null to clear.',
    example: 1,
  })
  @IsOptional()
  @ValidateIf((_, v: unknown) => v !== null && v !== undefined)
  @IsInt()
  cityId?: number | null;
}
