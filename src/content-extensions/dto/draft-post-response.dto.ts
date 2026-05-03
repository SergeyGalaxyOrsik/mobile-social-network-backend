import { ApiProperty } from '@nestjs/swagger';
import {
  PostAuthorDto,
  PostMediaItemDto,
} from '../../posts/dto/post-response.dto';

export class DraftPostResponseDto {
  @ApiProperty({ format: 'uuid' })
  public readonly draft_id!: string;

  @ApiProperty({ format: 'uuid' })
  public readonly user_id!: string;

  @ApiProperty({ type: PostAuthorDto })
  public readonly author!: PostAuthorDto;

  @ApiProperty()
  public readonly content!: string;

  @ApiProperty({ enum: ['public', 'private', 'followers'] })
  public readonly visibility!: string;

  @ApiProperty({
    description: 'Stable code for this draft until publish or delete',
  })
  public readonly post_code!: string;

  @ApiProperty({ format: 'date-time' })
  public readonly created_at!: string;

  @ApiProperty({ format: 'date-time' })
  public readonly updated_at!: string;

  @ApiProperty({ type: [PostMediaItemDto] })
  public readonly media!: PostMediaItemDto[];
}

export class DraftPostsListResponseDto {
  @ApiProperty({ type: [DraftPostResponseDto] })
  public readonly items!: DraftPostResponseDto[];

  @ApiProperty()
  public readonly total!: number;
}
