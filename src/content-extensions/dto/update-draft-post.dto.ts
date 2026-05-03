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

export class UpdateDraftPostDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32000)
  public readonly content?: string;

  @ApiPropertyOptional({ enum: VIS })
  @IsOptional()
  @IsString()
  @IsIn(VIS)
  public readonly visibility?: (typeof VIS)[number];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('4', { each: true })
  public readonly mediaIds?: string[];
}
