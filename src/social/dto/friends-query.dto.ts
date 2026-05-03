import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export enum FriendsListSort {
  RELEVANCE = 'relevance',
  USERNAME_ASC = 'username_asc',
  USERNAME_DESC = 'username_desc',
  FRIENDSHIP_CREATED_ASC = 'friendship_created_asc',
  FRIENDSHIP_CREATED_DESC = 'friendship_created_desc',
}

export class FriendsQueryDto {
  @ApiPropertyOptional({
    description:
      'Fuzzy / substring match on friend username (pg_trgm + ILIKE) and substring on bio',
    example: 'alex',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  public readonly q?: string;

  @ApiPropertyOptional({
    enum: FriendsListSort,
    default: FriendsListSort.USERNAME_ASC,
    description:
      'With q set, relevance orders by username similarity first; without q, relevance falls back to username ascending',
  })
  @IsOptional()
  @IsEnum(FriendsListSort)
  public readonly sort?: FriendsListSort;

  @ApiPropertyOptional({
    description: 'Case-insensitive username prefix filter (alphanumeric, underscore, hyphen)',
    example: 'jo',
  })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  @Matches(/^[a-zA-Z0-9_-]*$/)
  public readonly username_prefix?: string;

  @ApiPropertyOptional({
    description: 'Only friendships created at or after this instant (ISO 8601)',
    example: '2025-01-01T00:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  public readonly friendship_created_after?: string;

  @ApiPropertyOptional({
    description: 'Only friendships created strictly before this instant (ISO 8601)',
    example: '2026-01-01T00:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  public readonly friendship_created_before?: string;

  @ApiPropertyOptional({ example: 20, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  public readonly limit?: number;

  @ApiPropertyOptional({ example: 0, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  public readonly offset?: number;
}
