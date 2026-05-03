import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MediaService } from '../media/media.service';
import { S3Service } from '../storage/s3.service';
import type { CreatePostDto } from './dto/create-post.dto';
import type { FeedQueryDto } from './dto/feed-query.dto';
import {
  PostsSearchSort,
  type PostsSearchQueryDto,
} from './dto/posts-search-query.dto';
import type { PostResponseDto } from './dto/post-response.dto';
import { NotificationComposerService } from '../notifications/notification-composer.service';
import { SocialGraphRepository } from '../social/social-graph.repository';
import { UserBlocksService } from '../social/user-blocks.service';
import { parseHashtagsFromContent } from './domain/parse-hashtags-from-content';
import { tryNormalizeHashtagRouteParam } from './domain/normalize-hashtag-route-param';
import { PostsRepository, type PostFeedRow } from './posts.repository';
import { canViewerAccessPost } from './utils/post-visibility';

@Injectable()
export class PostsService {
  private readonly maxMediaPerPost: number;

  constructor(
    private readonly posts: PostsRepository,
    private readonly media: MediaService,
    private readonly s3: S3Service,
    private readonly config: ConfigService,
    private readonly socialGraph: SocialGraphRepository,
    private readonly userBlocks: UserBlocksService,
    private readonly notificationComposer: NotificationComposerService,
  ) {
    this.maxMediaPerPost = this.readNumberConfig('POST_MAX_MEDIA_COUNT', 10);
  }

  private readNumberConfig(key: string, defaultValue: number): number {
    const raw = this.config.get<string | undefined>(key);
    if (raw === undefined || raw === '') {
      return defaultValue;
    }
    const n = Number.parseInt(raw, 10);
    if (Number.isNaN(n)) {
      return defaultValue;
    }
    return n;
  }

  private mapFeedRow(row: PostFeedRow): PostResponseDto {
    return {
      post_id: row.post_id,
      user_id: row.user_id,
      author: {
        username: row.author.username,
        bio: row.author.bio,
        avatar: {
          media_id: row.author.avatar_id,
          url: row.author.avatar_path
            ? this.s3.publicUrlForKey(row.author.avatar_path)
            : null,
        },
      },
      content: row.content,
      visibility: row.visibility,
      post_code: row.post_code,
      created_at: row.created_at,
      updated_at: row.updated_at,
      likes_count: row.likes_count,
      comments_count: row.comments_count,
      media: row.media.map((m) => ({
        media_id: m.media_id,
        type: m.type,
        url: this.s3.publicUrlForKey(m.path),
      })),
      hashtags: [...row.hashtags],
    };
  }

  /**
   * Single post with media; 404 if missing or not visible to the viewer.
   */
  public async getPostById(
    postId: string,
    viewerUserId: string | null,
  ): Promise<PostResponseDto> {
    const row = await this.posts.findPostWithMediaById(postId);
    if (!row) {
      throw new NotFoundException('Post not found');
    }
    if (
      viewerUserId !== null &&
      viewerUserId !== row.user_id &&
      (await this.userBlocks.isEitherUserBlockingOther({
        userIdA: viewerUserId,
        userIdB: row.user_id,
      }))
    ) {
      throw new NotFoundException('Post not found');
    }
    const relations = await this.socialGraph.findViewerToAuthorRelation(
      viewerUserId,
      row.user_id,
    );
    if (
      !canViewerAccessPost(row, viewerUserId, {
        isFollowerOfAuthor: relations.isFollower,
        isFriendWithAuthor: relations.isFriend,
      })
    ) {
      throw new NotFoundException('Post not found');
    }
    return this.mapFeedRow(row);
  }

  /**
   * Maps a feed row to API shape (public for reuse by social profile).
   */
  public mapPostFeedRowToDto(row: PostFeedRow): PostResponseDto {
    return this.mapFeedRow(row);
  }

  public async getProfilePosts(params: {
    readonly profileUserId: string;
    readonly viewerUserId: string | null;
    readonly limit: number;
    readonly offset: number;
  }): Promise<{ items: PostResponseDto[]; total: number }> {
    const { rows, total } = await this.posts.findPostsForProfilePaginated(
      params.profileUserId,
      params.viewerUserId,
      params.limit,
      params.offset,
    );
    return {
      items: rows.map((r) => this.mapFeedRow(r)),
      total,
    };
  }

  async create(userId: string, dto: CreatePostDto): Promise<PostResponseDto> {
    const visibility = dto.visibility ?? 'public';
    const rawIds = dto.mediaIds ?? [];
    const unique = [...new Set(rawIds)];
    if (unique.length !== rawIds.length) {
      throw new BadRequestException('Duplicate media IDs');
    }
    if (unique.length > this.maxMediaPerPost) {
      throw new BadRequestException('Too many media attachments');
    }
    if (unique.length > 0) {
      const ready = await this.media.filterReadyMediaIdsForUser(userId, unique);
      if (ready.length !== unique.length) {
        throw new BadRequestException(
          'Invalid, incomplete, or foreign media uploads',
        );
      }
    }
    const hashtagNames = parseHashtagsFromContent(dto.content);
    const postRow = await this.posts.createWithMedia(
      userId,
      dto.content,
      visibility,
      unique,
      hashtagNames,
    );
    const full = await this.posts.findPostWithMediaById(postRow.post_id);
    if (!full) {
      throw new Error('Post not found after insert');
    }
    if (full.visibility !== 'private') {
      const friendIds = await this.socialGraph.listFriendUserIds(userId);
      const recipientUserIds = friendIds.filter((id) => id !== userId);
      if (recipientUserIds.length > 0) {
        this.notificationComposer.scheduleFriendNewPost({
          recipientUserIds,
          postId: full.post_id,
          postCode: full.post_code,
          authorUserId: full.user_id,
          authorUsername: full.author.username,
        });
      }
    }
    return this.mapFeedRow(full);
  }

  /**
   * Returns a paginated feed of public posts (newest first).
   */
  async getFeed(
    query: FeedQueryDto,
  ): Promise<{ items: PostResponseDto[]; total: number }> {
    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;
    const { rows, total } = await this.posts.findPublicFeedPaginated(
      limit,
      offset,
    );
    return {
      items: rows.map((r) => this.mapFeedRow(r)),
      total,
    };
  }

  /**
   * Public posts that contain the given hashtag (normalized path segment).
   */
  public async getFeedByHashtag(
    hashtagRaw: string,
    query: FeedQueryDto,
  ): Promise<{ items: PostResponseDto[]; total: number }> {
    const normalized = tryNormalizeHashtagRouteParam(hashtagRaw);
    if (normalized === null) {
      throw new BadRequestException('Invalid hashtag');
    }
    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;
    const { rows, total } = await this.posts.findPublicFeedByHashtagPaginated(
      normalized,
      limit,
      offset,
    );
    return {
      items: rows.map((r) => this.mapFeedRow(r)),
      total,
    };
  }

  /**
   * Search posts visible to the viewer: fuzzy / substring on content, optional filters, sort.
   */
  public async searchPosts(
    query: PostsSearchQueryDto,
    viewerUserId: string | null,
  ): Promise<{ items: PostResponseDto[]; total: number }> {
    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;
    const q = query.q?.trim() ?? '';
    const sort =
      query.sort ??
      (q.length > 0 ? PostsSearchSort.RELEVANCE : PostsSearchSort.CREATED_AT_DESC);
    const { rows, total } = await this.posts.findPostsSearchPaginated({
      viewerUserId,
      q,
      authorUserId: query.author_user_id ?? null,
      visibilityFilter: query.visibility ?? null,
      sort,
      limit,
      offset,
    });
    return {
      items: rows.map((r) => this.mapFeedRow(r)),
      total,
    };
  }
}
