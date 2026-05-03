import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

const VIS = ['public', 'private', 'followers'] as const;

export class CreatePostDto {
  @ApiProperty({ maxLength: 32000, example: 'Hello' })
  @IsString()
  @MinLength(1)
  @MaxLength(32000)
  content: string;

  @ApiPropertyOptional({
    enum: VIS,
    default: 'public',
    description: 'Defaults to public when omitted',
  })
  @IsOptional()
  @IsString()
  @IsIn(VIS)
  visibility?: (typeof VIS)[number];

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    description:
      'Completed media upload IDs (same user, upload_status=ready). Order is preserved.',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  mediaIds?: string[];
}
