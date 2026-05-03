import { Injectable, NotFoundException } from '@nestjs/common';
import { PostsRepository } from '../posts/posts.repository';
import { SocialGraphRepository } from '../social/social-graph.repository';
import { canViewerAccessPost } from '../posts/utils/post-visibility';
import type { RecordViewResponseDto } from './dto/record-view-response.dto';
import { ContentViewsRepository } from './content-views.repository';

/**
 * Records deduped authenticated views and exposes aggregate read model.
 */
@Injectable()
export class ContentViewsService {
  constructor(
    private readonly posts: PostsRepository,
    private readonly views: ContentViewsRepository,
    private readonly socialGraph: SocialGraphRepository,
  ) {}

  public async recordView(params: {
    readonly postId: string;
    readonly viewerUserId: string | null;
  }): Promise<RecordViewResponseDto> {
    if (params.viewerUserId === null) {
      return this.recordAnonymousView(params.postId);
    }
    return this.recordAuthenticatedView({
      viewerUserId: params.viewerUserId,
      postId: params.postId,
    });
  }

  private async recordAnonymousView(
    postId: string,
  ): Promise<RecordViewResponseDto> {
    const summary = await this.posts.findPostSummaryById(postId);
    if (!summary || summary.visibility !== 'public') {
      throw new NotFoundException('Post not found');
    }
    const distinct_viewers =
      await this.views.countDistinctViewersForPost(postId);
    return { recorded: false, distinct_viewers };
  }

  public async recordAuthenticatedView(params: {
    readonly viewerUserId: string;
    readonly postId: string;
  }): Promise<RecordViewResponseDto> {
    const row = await this.posts.findPostWithMediaById(params.postId);
    if (!row) {
      throw new NotFoundException('Post not found');
    }
    const relations = await this.socialGraph.findViewerToAuthorRelation(
      params.viewerUserId,
      row.user_id,
    );
    if (
      !canViewerAccessPost(row, params.viewerUserId, {
        isFollowerOfAuthor: relations.isFollower,
        isFriendWithAuthor: relations.isFriend,
      })
    ) {
      throw new NotFoundException('Post not found');
    }
    await this.views.upsertView(params.viewerUserId, params.postId);
    const distinct_viewers = await this.views.countDistinctViewersForPost(
      params.postId,
    );
    return { recorded: true, distinct_viewers };
  }
}
