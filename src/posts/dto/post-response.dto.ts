import { ApiProperty } from '@nestjs/swagger';

export class PostAuthorAvatarDto {
  @ApiProperty({ format: 'uuid', nullable: true })
  public readonly media_id!: string | null;

  @ApiProperty({
    nullable: true,
    example: 'http://127.0.0.1:9000/tomo-media/media/uuid/avatar.jpg',
  })
  public readonly url!: string | null;
}

export class PostAuthorDto {
  @ApiProperty()
  public readonly username!: string;

  @ApiProperty({ nullable: true })
  public readonly bio!: string | null;

  @ApiProperty({ type: PostAuthorAvatarDto })
  public readonly avatar!: PostAuthorAvatarDto;
}

export class PostMediaItemDto {
  @ApiProperty({ format: 'uuid' })
  media_id: string;

  @ApiProperty({ example: 'image/jpeg' })
  type: string;

  @ApiProperty({
    example: 'http://127.0.0.1:9000/tomo-media/media/uuid/file.jpg',
  })
  url: string;
}

export class PostResponseDto {
  @ApiProperty({ format: 'uuid' })
  post_id: string;

  @ApiProperty({ format: 'uuid' })
  user_id: string;

  @ApiProperty({
    type: PostAuthorDto,
    description: 'Public profile fields of the author',
  })
  public readonly author!: PostAuthorDto;

  @ApiProperty()
  content: string;

  @ApiProperty({ enum: ['public', 'private', 'followers'] })
  visibility: string;

  @ApiProperty()
  post_code: string;

  @ApiProperty()
  created_at: Date;

  @ApiProperty()
  updated_at: Date;

  @ApiProperty({
    example: 3,
    description:
      'Number of reactions with type `like` on the post (other reaction types are not included)',
  })
  likes_count: number;

  @ApiProperty({ example: 1, description: 'Number of comments on the post' })
  comments_count: number;

  @ApiProperty({
    type: [PostMediaItemDto],
    description: 'Ordered post attachments',
  })
  media: PostMediaItemDto[];

  @ApiProperty({
    type: [String],
    example: ['travel', 'food'],
    description:
      'Hashtags parsed from content, normalized lowercase (unique, alphabetical in API)',
  })
  hashtags: string[];
}
