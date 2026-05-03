import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

const VIS = ['public', 'private', 'followers'] as const;

export class CreateDraftPostDto {
  @ApiPropertyOptional({
    description: 'Post body (may include #hashtags for publish)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(32000)
  public readonly content?: string;

  @ApiPropertyOptional({ enum: VIS, default: 'public' })
  @IsOptional()
  @IsString()
  @IsIn(VIS)
  public readonly visibility?: (typeof VIS)[number];

  @ApiPropertyOptional({
    type: [String],
    description:
      'Ordered attachment IDs (same rules as published posts on publish)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('4', { each: true })
  public readonly mediaIds?: string[];
}
