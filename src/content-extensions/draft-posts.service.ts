import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Pool } from 'pg';
import { MediaService } from '../media/media.service';
import { NotificationComposerService } from '../notifications/notification-composer.service';
import { parseHashtagsFromContent } from '../posts/domain/parse-hashtags-from-content';
import type { FeedQueryDto } from '../posts/dto/feed-query.dto';
import type { PostResponseDto } from '../posts/dto/post-response.dto';
import { PostsRepository } from '../posts/posts.repository';
import { PostsService } from '../posts/posts.service';
import { SocialGraphRepository } from '../social/social-graph.repository';
import { S3Service } from '../storage/s3.service';
import type { CreateDraftPostDto } from './dto/create-draft-post.dto';
import type { DraftPostResponseDto } from './dto/draft-post-response.dto';
import type { DraftPostsListResponseDto } from './dto/draft-post-response.dto';
import type { UpdateDraftPostDto } from './dto/update-draft-post.dto';
import {
  DraftPostsRepository,
  type DraftFeedRow,
} from './draft-posts.repository';

/**
 * Draft lifecycle and publish into `posts` (new `post_code` per policy).
 */
@Injectable()
export class DraftPostsService {
  private readonly maxMediaPerPost: number;

  constructor(
    @Inject('PG_POOL') private readonly pool: Pool,
    private readonly drafts: DraftPostsRepository,
    private readonly posts: PostsRepository,
    private readonly postsService: PostsService,
    private readonly media: MediaService,
    private readonly s3: S3Service,
    private readonly config: ConfigService,
    private readonly socialGraph: SocialGraphRepository,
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

  private mapDraft(row: DraftFeedRow): DraftPostResponseDto {
    return {
      draft_id: row.draft_id,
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
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at.toISOString(),
      media: row.media.map((m) => ({
        media_id: m.media_id,
        type: m.type,
        url: this.s3.publicUrlForKey(m.path),
      })),
    };
  }

  private async validateMediaForOwner(
    userId: string,
    mediaIds: readonly string[],
  ): Promise<void> {
    const unique = [...new Set(mediaIds)];
    if (unique.length !== mediaIds.length) {
      throw new BadRequestException('Duplicate media IDs');
    }
    if (unique.length > this.maxMediaPerPost) {
      throw new BadRequestException('Too many media attachments');
    }
    if (unique.length === 0) {
      return;
    }
    const ready = await this.media.filterReadyMediaIdsForUser(userId, unique);
    if (ready.length !== unique.length) {
      throw new BadRequestException(
        'Invalid, incomplete, or foreign media uploads',
      );
    }
  }

  public async createDraft(
    userId: string,
    dto: CreateDraftPostDto,
  ): Promise<DraftPostResponseDto> {
    const content = dto.content ?? '';
    const visibility = dto.visibility ?? 'public';
    const mediaIds = dto.mediaIds ?? [];
    await this.validateMediaForOwner(userId, mediaIds);
    const row = await this.drafts.insertDraft({
      userId,
      content,
      visibility,
      mediaIds: uniqueOrdered(mediaIds),
    });
    const full = await this.drafts.findDraftWithMediaById(row.draft_id, userId);
    if (!full) {
      throw new Error('Draft not found after insert');
    }
    return this.mapDraft(full);
  }

  public async updateDraft(
    userId: string,
    draftId: string,
    dto: UpdateDraftPostDto,
  ): Promise<DraftPostResponseDto> {
    if (
      dto.content === undefined &&
      dto.visibility === undefined &&
      dto.mediaIds === undefined
    ) {
      throw new BadRequestException('No fields to update');
    }
    if (dto.mediaIds !== undefined) {
      await this.validateMediaForOwner(userId, dto.mediaIds);
    }
    const updated = await this.drafts.updateDraft({
      draftId,
      userId,
      content: dto.content,
      visibility: dto.visibility,
      mediaIds:
        dto.mediaIds === undefined ? undefined : uniqueOrdered(dto.mediaIds),
    });
    if (!updated) {
      throw new NotFoundException('Draft not found');
    }
    const full = await this.drafts.findDraftWithMediaById(draftId, userId);
    if (!full) {
      throw new NotFoundException('Draft not found');
    }
    return this.mapDraft(full);
  }

  public async getDraftById(
    userId: string,
    draftId: string,
  ): Promise<DraftPostResponseDto> {
    const full = await this.drafts.findDraftWithMediaById(draftId, userId);
    if (!full) {
      throw new NotFoundException('Draft not found');
    }
    return this.mapDraft(full);
  }

  public async getDraftByPostCode(
    userId: string,
    postCode: string,
  ): Promise<DraftPostResponseDto> {
    const full = await this.drafts.findDraftWithMediaByPostCode(
      postCode,
      userId,
    );
    if (!full) {
      throw new NotFoundException('Draft not found');
    }
    return this.mapDraft(full);
  }

  public async listDrafts(
    userId: string,
    query: FeedQueryDto,
  ): Promise<DraftPostsListResponseDto> {
    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;
    const { rows, total } = await this.drafts.listDraftsPaginated(
      userId,
      limit,
      offset,
    );
    return { items: rows.map((r) => this.mapDraft(r)), total };
  }

  public async deleteDraft(userId: string, draftId: string): Promise<void> {
    const ok = await this.drafts.deleteById(draftId, userId);
    if (!ok) {
      throw new NotFoundException('Draft not found');
    }
  }

  public async publishDraft(
    userId: string,
    draftId: string,
  ): Promise<PostResponseDto> {
    const preview = await this.drafts.findDraftWithMediaById(draftId, userId);
    if (!preview) {
      throw new NotFoundException('Draft not found');
    }
    const mediaIds = preview.media.map((m) => m.media_id);
    await this.validateMediaForOwner(userId, mediaIds);
    const hashtagNames = parseHashtagsFromContent(preview.content);
    const client = await this.pool.connect();
    let newPostId: string;
    try {
      await client.query('BEGIN');
      const ordered = await this.drafts.listMediaIdsOrdered(client, draftId);
      const post = await this.posts.insertPublishedPostWithMedia(
        client,
        userId,
        preview.content,
        preview.visibility,
        ordered,
        hashtagNames,
      );
      const deleted = await this.drafts.deleteByIdWithClient(
        client,
        draftId,
        userId,
      );
      if (!deleted) {
        throw new NotFoundException('Draft not found');
      }
      await client.query('COMMIT');
      newPostId = post.post_id;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
    const full = await this.posts.findPostWithMediaById(newPostId);
    if (!full) {
      throw new Error('Published post not found after insert');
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
    return this.postsService.mapPostFeedRowToDto(full);
  }
}

function uniqueOrdered(ids: readonly string[]): string[] {
  return [...new Set(ids)];
}
