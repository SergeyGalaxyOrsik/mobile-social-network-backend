import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationComposerService } from '../notifications/notification-composer.service';
import { PostsService } from '../posts/posts.service';
import { S3Service } from '../storage/s3.service';
import type { CreateUserReportDto } from './dto/create-user-report.dto';
import {
  FriendsListSort,
  type FriendsQueryDto,
} from './dto/friends-query.dto';
import type { PaginationQueryDto } from './dto/pagination-query.dto';
import type { ProfilePostsQueryDto } from './dto/profile-posts-query.dto';
import type {
  CreateUserReportResponseDto,
  FriendListItemDto,
  FriendRequestItemDto,
  FriendRequestListResponseDto,
  FriendsListResponseDto,
  SendFriendRequestResponseDto,
  UserProfileResponseDto,
  UserSearchItemDto,
  UserSearchResponseDto,
} from './dto/social-response.dto';
import type { UserSearchQueryDto } from './dto/user-search-query.dto';
import type { ProfileWithRelationRow } from './social-graph.repository';
import { SocialGraphRepository } from './social-graph.repository';
import { UserBlocksService } from './user-blocks.service';
import { ReportsService } from '../moderation/reports.service';

function isPostgresUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: string }).code === '23505'
  );
}

@Injectable()
export class SocialService {
  constructor(
    private readonly socialGraph: SocialGraphRepository,
    private readonly userBlocks: UserBlocksService,
    private readonly postsService: PostsService,
    private readonly s3: S3Service,
    private readonly notificationComposer: NotificationComposerService,
    private readonly reports: ReportsService,
  ) {}

  public async listFriends(params: {
    readonly viewerUserId: string;
    readonly query: FriendsQueryDto;
  }): Promise<FriendsListResponseDto> {
    const limit = params.query.limit ?? 20;
    const offset = params.query.offset ?? 0;
    const q = params.query.q?.trim() ?? '';
    const sort = params.query.sort ?? FriendsListSort.USERNAME_ASC;
    const usernamePrefix = params.query.username_prefix?.trim() ?? '';
    const { rows, total } = await this.socialGraph.findFriendsPaginated({
      userId: params.viewerUserId,
      q,
      sort,
      usernamePrefix,
      friendshipCreatedAfter: params.query.friendship_created_after ?? null,
      friendshipCreatedBefore: params.query.friendship_created_before ?? null,
      limit,
      offset,
    });
    const items: FriendListItemDto[] = rows.map((r) => ({
      user_id: r.friend_user_id,
      username: r.username,
      bio: r.bio,
      avatar: {
        media_id: r.avatar_id,
        url:
          r.avatar_path !== null
            ? this.s3.publicUrlForKey(r.avatar_path)
            : null,
      },
      friendship_created_at: r.friendship_created_at.toISOString(),
    }));
    return { items, total };
  }

  public async searchUsers(params: {
    readonly viewerUserId: string;
    readonly query: UserSearchQueryDto;
  }): Promise<UserSearchResponseDto> {
    const trimmed = params.query.q.trim();
    if (trimmed.length === 0) {
      throw new BadRequestException('Query must not be empty');
    }
    const limit = params.query.limit ?? 20;
    const offset = params.query.offset ?? 0;
    const rows = await this.socialGraph.searchUsers({
      viewerUserId: params.viewerUserId,
      query: trimmed,
      limit,
      offset,
    });
    const items: UserSearchItemDto[] = rows.map((r) => ({
      user_id: r.user_id,
      username: r.username,
      bio: r.bio,
    }));
    return { items };
  }

  public async sendFriendRequest(params: {
    readonly requesterId: string;
    readonly targetUserId: string;
  }): Promise<SendFriendRequestResponseDto> {
    if (params.requesterId === params.targetUserId) {
      throw new BadRequestException('Cannot send a friend request to yourself');
    }
    const targetExists = await this.socialGraph.userExists(params.targetUserId);
    if (!targetExists) {
      throw new NotFoundException('User not found');
    }
    const alreadyFriends = await this.socialGraph.areFriends(
      params.requesterId,
      params.targetUserId,
    );
    if (alreadyFriends) {
      throw new ConflictException('Already friends');
    }
    if (
      await this.userBlocks.isEitherUserBlockingOther({
        userIdA: params.requesterId,
        userIdB: params.targetUserId,
      })
    ) {
      throw new ForbiddenException('Cannot send a friend request to this user');
    }
    try {
      const result = await this.socialGraph.sendFriendRequest(
        params.requesterId,
        params.targetUserId,
      );
      if (result.kind === 'auto_accepted') {
        const requesterName =
          (await this.socialGraph.getUsername(params.requesterId)) ?? 'Someone';
        const targetName =
          (await this.socialGraph.getUsername(params.targetUserId)) ?? 'Someone';
        this.notificationComposer.scheduleFriendAdded({
          recipientUserId: params.requesterId,
          peerUserId: params.targetUserId,
          peerUsername: targetName,
        });
        this.notificationComposer.scheduleFriendAdded({
          recipientUserId: params.targetUserId,
          peerUserId: params.requesterId,
          peerUsername: requesterName,
        });
        return { outcome: 'friends', request_id: null };
      }
      if (result.kind === 'already_pending') {
        throw new ConflictException('Friend request already pending');
      }
      const fromUsername =
        (await this.socialGraph.getUsername(params.requesterId)) ?? 'Someone';
      this.notificationComposer.scheduleFriendRequestCreated({
        recipientUserId: params.targetUserId,
        requestId: result.request_id,
        fromUserId: params.requesterId,
        fromUsername,
      });
      return { outcome: 'pending', request_id: result.request_id };
    } catch (err) {
      if (isPostgresUniqueViolation(err)) {
        throw new ConflictException('Friend request already pending');
      }
      throw err;
    }
  }

  public async acceptFriendRequest(params: {
    readonly recipientId: string;
    readonly requestId: string;
  }): Promise<void> {
    const outcome = await this.socialGraph.acceptFriendRequest({
      recipientId: params.recipientId,
      requestId: params.requestId,
    });
    if (outcome.status === 'not_found') {
      throw new NotFoundException('Friend request not found');
    }
    const accepterName =
      (await this.socialGraph.getUsername(outcome.recipientId)) ?? 'Someone';
    this.notificationComposer.scheduleFriendAdded({
      recipientUserId: outcome.requesterId,
      peerUserId: outcome.recipientId,
      peerUsername: accepterName,
    });
  }

  public async declineFriendRequest(params: {
    readonly recipientId: string;
    readonly requestId: string;
  }): Promise<void> {
    const outcome = await this.socialGraph.declineFriendRequest({
      recipientId: params.recipientId,
      requestId: params.requestId,
    });
    if (outcome === 'not_found') {
      throw new NotFoundException('Friend request not found');
    }
  }

  public async cancelOutgoingFriendRequest(params: {
    readonly requesterId: string;
    readonly requestId: string;
  }): Promise<void> {
    const outcome = await this.socialGraph.cancelOutgoingFriendRequest({
      requesterId: params.requesterId,
      requestId: params.requestId,
    });
    if (outcome === 'not_found') {
      throw new NotFoundException('Friend request not found');
    }
  }

  public async listIncomingFriendRequests(params: {
    readonly recipientId: string;
    readonly query: PaginationQueryDto;
  }): Promise<FriendRequestListResponseDto> {
    const limit = params.query.limit ?? 20;
    const offset = params.query.offset ?? 0;
    const page = await this.socialGraph.listIncomingFriendRequests({
      recipientId: params.recipientId,
      limit,
      offset,
    });
    return {
      items: page.items.map((r) => this.mapFriendRequestItem(r)),
      total: page.total,
    };
  }

  public async listOutgoingFriendRequests(params: {
    readonly requesterId: string;
    readonly query: PaginationQueryDto;
  }): Promise<FriendRequestListResponseDto> {
    const limit = params.query.limit ?? 20;
    const offset = params.query.offset ?? 0;
    const page = await this.socialGraph.listOutgoingFriendRequests({
      requesterId: params.requesterId,
      limit,
      offset,
    });
    return {
      items: page.items.map((r) => this.mapFriendRequestItem(r)),
      total: page.total,
    };
  }

  public async getUserProfile(params: {
    readonly viewerUserId: string;
    readonly profileUserId: string;
    readonly query: ProfilePostsQueryDto;
  }): Promise<UserProfileResponseDto> {
    const exists = await this.socialGraph.userExists(params.profileUserId);
    if (!exists) {
      throw new NotFoundException('User not found');
    }
    if (
      params.viewerUserId !== params.profileUserId &&
      (await this.userBlocks.isEitherUserBlockingOther({
        userIdA: params.viewerUserId,
        userIdB: params.profileUserId,
      }))
    ) {
      throw new NotFoundException('User not found');
    }
    const row = await this.socialGraph.findProfileWithRelation(
      params.profileUserId,
      params.viewerUserId,
    );
    if (!row) {
      throw new NotFoundException('Profile not found');
    }
    const limit = params.query.limit ?? 20;
    const offset = params.query.offset ?? 0;
    const postsPage = await this.postsService.getProfilePosts({
      profileUserId: params.profileUserId,
      viewerUserId: params.viewerUserId,
      limit,
      offset,
    });
    return {
      user_id: row.user_id,
      username: row.username,
      bio: row.bio,
      birth_date: row.birth_date,
      avatar: {
        media_id: row.avatar_id,
        url:
          row.avatar_path !== null
            ? this.s3.publicUrlForKey(row.avatar_path)
            : null,
      },
      relationship: SocialService.resolveRelationship(
        row,
        params.viewerUserId,
        params.profileUserId,
      ),
      posts: postsPage.items,
      posts_total: postsPage.total,
    };
  }

  public async createUserReport(params: {
    readonly reporterId: string;
    readonly reportedUserId: string;
    readonly dto: CreateUserReportDto;
  }): Promise<CreateUserReportResponseDto> {
    return this.reports.createUserReport({
      reporterId: params.reporterId,
      reportedUserId: params.reportedUserId,
      dto: params.dto,
    });
  }

  private mapFriendRequestItem(row: {
    readonly request_id: string;
    readonly peer_user_id: string;
    readonly peer_username: string;
    readonly created_at: Date;
  }): FriendRequestItemDto {
    return {
      request_id: row.request_id,
      peer_user_id: row.peer_user_id,
      peer_username: row.peer_username,
      created_at: row.created_at.toISOString(),
    };
  }

  private static resolveRelationship(
    row: ProfileWithRelationRow,
    viewerUserId: string,
    profileUserId: string,
  ): UserProfileResponseDto['relationship'] {
    if (viewerUserId === profileUserId) {
      return 'self';
    }
    if (row.is_friend) {
      return 'friend';
    }
    if (row.has_outgoing_friend_request) {
      return 'outgoing_friend_request';
    }
    if (row.has_incoming_friend_request) {
      return 'incoming_friend_request';
    }
    if (row.is_following) {
      return 'following';
    }
    return 'none';
  }
}
