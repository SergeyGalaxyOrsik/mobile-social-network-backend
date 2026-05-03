import { ApiProperty } from '@nestjs/swagger';
import { PostResponseDto } from '../../posts/dto/post-response.dto';

export class CustomTagBriefResponseDto {
  @ApiProperty({ format: 'uuid' })
  public readonly tag_id!: string;

  @ApiProperty({ example: 'read-later' })
  public readonly name!: string;
}

export class SavedPostItemResponseDto {
  @ApiProperty({ type: PostResponseDto })
  public readonly post!: PostResponseDto;

  @ApiProperty({ format: 'date-time' })
  public readonly saved_at!: string;

  @ApiProperty({ type: [CustomTagBriefResponseDto] })
  public readonly custom_tags!: CustomTagBriefResponseDto[];
}

export class SavedPostsListResponseDto {
  @ApiProperty({ type: [SavedPostItemResponseDto] })
  public readonly items!: SavedPostItemResponseDto[];

  @ApiProperty({ example: 10 })
  public readonly total!: number;
}
