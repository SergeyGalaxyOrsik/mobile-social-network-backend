import { Injectable, NotFoundException } from '@nestjs/common';
import type { FeedQueryDto } from '../posts/dto/feed-query.dto';
import { PostsService } from '../posts/posts.service';
import {
  PostsRepository,
  type SavedPostFeedRow,
} from '../posts/posts.repository';
import { SocialGraphRepository } from '../social/social-graph.repository';
import { canViewerAccessPost } from '../posts/utils/post-visibility';
import type { SavedPostItemResponseDto } from './dto/saved-post-item-response.dto';
import type { SavedPostsListResponseDto } from './dto/saved-post-item-response.dto';
import { SavedPostsRepository } from './saved-posts.repository';

/**
 * Bookmarks: save/unsave and list with current visibility rules.
 */
@Injectable()
export class SavedPostsService {
  constructor(
    private readonly posts: PostsRepository,
    private readonly savedPosts: SavedPostsRepository,
    private readonly socialGraph: SocialGraphRepository,
    private readonly postsService: PostsService,
  ) {}

  private async assertPostVisibleToViewer(
    postId: string,
    viewerUserId: string,
  ): Promise<void> {
    const row = await this.posts.findPostWithMediaById(postId);
    if (!row) {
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
  }

  public async savePost(userId: string, postId: string): Promise<void> {
    await this.assertPostVisibleToViewer(postId, userId);
    await this.savedPosts.upsertSave(userId, postId);
  }

  public async unsavePost(userId: string, postId: string): Promise<void> {
    const removed = await this.savedPosts.deleteSave(userId, postId);
    if (!removed) {
      throw new NotFoundException('Saved post not found');
    }
  }

  private mapSavedRow(row: SavedPostFeedRow): SavedPostItemResponseDto {
    return {
      post: this.postsService.mapPostFeedRowToDto(row),
      saved_at: row.saved_at.toISOString(),
      custom_tags: row.custom_tags.map((t) => ({
        tag_id: t.tag_id,
        name: t.name,
      })),
    };
  }

  public async listSavedPosts(
    userId: string,
    query: FeedQueryDto,
  ): Promise<SavedPostsListResponseDto> {
    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;
    const { rows, total } = await this.posts.findSavedPostsFeedPaginated(
      userId,
      limit,
      offset,
    );
    return {
      items: rows.map((r) => this.mapSavedRow(r)),
      total,
    };
  }
}
