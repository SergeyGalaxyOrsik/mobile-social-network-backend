import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PostResponseDto } from '../../posts/dto/post-response.dto';

export class UserSearchItemDto {
  @ApiProperty({ format: 'uuid' })
  public readonly user_id!: string;

  @ApiProperty()
  public readonly username!: string;

  @ApiProperty({ nullable: true })
  public readonly bio!: string | null;
}

export class UserSearchResponseDto {
  @ApiProperty({ type: [UserSearchItemDto] })
  public readonly items!: UserSearchItemDto[];
}

export class ProfileAvatarDto {
  @ApiProperty({ format: 'uuid', nullable: true })
  public readonly media_id!: string | null;

  @ApiProperty({ nullable: true })
  public readonly url!: string | null;
}

export class FriendListItemDto {
  @ApiProperty({ format: 'uuid' })
  public readonly user_id!: string;

  @ApiProperty()
  public readonly username!: string;

  @ApiProperty({ nullable: true })
  public readonly bio!: string | null;

  @ApiProperty({ type: ProfileAvatarDto })
  public readonly avatar!: ProfileAvatarDto;

  @ApiProperty({
    description: 'When the friendship row was created (ISO datetime)',
  })
  public readonly friendship_created_at!: string;
}

export class FriendsListResponseDto {
  @ApiProperty({ type: [FriendListItemDto] })
  public readonly items!: FriendListItemDto[];

  @ApiProperty()
  public readonly total!: number;
}

export class FriendRequestItemDto {
  @ApiProperty({ format: 'uuid' })
  public readonly request_id!: string;

  @ApiProperty({ format: 'uuid' })
  public readonly peer_user_id!: string;

  @ApiProperty()
  public readonly peer_username!: string;

  @ApiProperty()
  public readonly created_at!: string;
}

export class FriendRequestListResponseDto {
  @ApiProperty({ type: [FriendRequestItemDto] })
  public readonly items!: FriendRequestItemDto[];

  @ApiProperty()
  public readonly total!: number;
}

export class SendFriendRequestResponseDto {
  @ApiProperty({ enum: ['pending', 'friends'] })
  public readonly outcome!: 'pending' | 'friends';

  @ApiPropertyOptional({ format: 'uuid', description: 'Present when outcome is pending' })
  public readonly request_id?: string | null;
}

export class UserProfileResponseDto {
  @ApiProperty({ format: 'uuid' })
  public readonly user_id!: string;

  @ApiProperty()
  public readonly username!: string;

  @ApiProperty({ nullable: true })
  public readonly bio!: string | null;

  @ApiProperty({ nullable: true, description: 'ISO date (YYYY-MM-DD)' })
  public readonly birth_date!: string | null;

  @ApiProperty({ type: ProfileAvatarDto })
  public readonly avatar!: ProfileAvatarDto;

  @ApiProperty({
    enum: [
      'self',
      'none',
      'friend',
      'following',
      'outgoing_friend_request',
      'incoming_friend_request',
    ],
  })
  public readonly relationship!: string;

  @ApiProperty({ type: [PostResponseDto] })
  public readonly posts!: PostResponseDto[];

  @ApiProperty()
  public readonly posts_total!: number;
}

export class CreateUserReportResponseDto {
  @ApiProperty({ format: 'uuid' })
  public readonly report_id!: string;
}
