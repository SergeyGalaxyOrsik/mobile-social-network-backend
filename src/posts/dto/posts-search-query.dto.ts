import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const POST_VISIBILITY = ['public', 'private', 'followers'] as const;

export enum PostsSearchSort {
  RELEVANCE = 'relevance',
  CREATED_AT_DESC = 'created_at_desc',
  CREATED_AT_ASC = 'created_at_asc',
  LIKES_DESC = 'likes_desc',
  COMMENTS_DESC = 'comments_desc',
}

export class PostsSearchQueryDto {
  @ApiPropertyOptional({
    description:
      'Fuzzy / substring match on post content (pg_trgm + ILIKE). Empty omits text filter.',
    example: 'travel',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  public readonly q?: string;

  @ApiPropertyOptional({
    enum: PostsSearchSort,
    default: PostsSearchSort.CREATED_AT_DESC,
    description:
      'With q set, relevance orders by content similarity; without q, relevance is newest first',
  })
  @IsOptional()
  @IsEnum(PostsSearchSort)
  public readonly sort?: PostsSearchSort;

  @ApiPropertyOptional({
    description: 'Restrict to posts by this author',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID('4')
  public readonly author_user_id?: string;

  @ApiPropertyOptional({
    enum: POST_VISIBILITY,
    description: 'Restrict by visibility (private only matches the viewer’s own posts)',
  })
  @IsOptional()
  @IsString()
  @IsIn(POST_VISIBILITY)
  public readonly visibility?: (typeof POST_VISIBILITY)[number];

  @ApiPropertyOptional({ example: 20, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  public readonly limit?: number;

  @ApiPropertyOptional({ example: 0, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  public readonly offset?: number;
}
