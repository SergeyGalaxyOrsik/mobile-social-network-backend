import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

const DIRECT_MESSAGE_MAX_LEN = 4000;
const MAX_MEDIA_IDS = 10;

export class DirectChatSendDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  public readonly peer_user_id!: string;

  @ApiPropertyOptional({
    example: 'Hello!',
    maxLength: DIRECT_MESSAGE_MAX_LEN,
  })
  @IsOptional()
  @IsString()
  @MaxLength(DIRECT_MESSAGE_MAX_LEN)
  public readonly body?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_MEDIA_IDS)
  @IsUUID('4', { each: true })
  public readonly media_ids?: string[];
}
