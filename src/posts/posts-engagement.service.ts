import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CommentLikesRepository } from './comment-likes.repository';
import { isPostReactionTypeCode } from './domain/post-reaction.constants';
import type { CommentWithLikesRow } from './post-comments.repository';
import { PostCommentsRepository } from './post-comments.repository';
import { PostReactionsRepository } from './post-reactions.repository';
import { SocialGraphRepository } from '../social/social-graph.repository';
import { PostsRepository } from './posts.repository';
import { canViewerAccessPost } from './utils/post-visibility';

const DEFAULT_REACTION_TYPE = 'like' as const;

@Injectable()
export class PostsEngagementService {
  constructor(
    private readonly posts: PostsRepository,
    private readonly reactions: PostReactionsRepository,
    private readonly comments: PostCommentsRepository,
    private readonly commentLikes: CommentLikesRepository,
    private readonly socialGraph: SocialGraphRepository,
  ) {}

  /**
   * Returns 404 when the post is missing or not visible to the viewer.
   */
  private async assertPostAccessible(
    postId: string,
    viewerUserId: string | null,
  ): Promise<void> {
    const summary = await this.posts.findPostSummaryById(postId);
    if (!summary) {
      throw new NotFoundException('Post not found');
    }
    const relations = await this.socialGraph.findViewerToAuthorRelation(
      viewerUserId,
      summary.user_id,
    );
    if (
      !canViewerAccessPost(summary, viewerUserId, {
        isFollowerOfAuthor: relations.isFollower,
        isFriendWithAuthor: relations.isFriend,
      })
    ) {
      throw new NotFoundException('Post not found');
    }
  }

  private async assertAuthenticatedViewer(
    postId: string,
    userId: string,
  ): Promise<void> {
    await this.assertPostAccessible(postId, userId);
  }

  public async addPostReaction(params: {
    readonly userId: string;
    readonly postId: string;
    readonly reactionType: string;
  }): Promise<void> {
    const type =
      params.reactionType === '' ? DEFAULT_REACTION_TYPE : params.reactionType;
    if (!isPostReactionTypeCode(type)) {
      throw new BadRequestException('Invalid reaction type');
    }
    await this.assertAuthenticatedViewer(params.postId, params.userId);
    await this.reactions.addReaction({
      userId: params.userId,
      postId: params.postId,
      reactionType: type,
    });
  }

  public async removePostReaction(params: {
    readonly userId: string;
    readonly postId: string;
    readonly reactionType: string;
  }): Promise<void> {
    const type =
      params.reactionType === '' ? DEFAULT_REACTION_TYPE : params.reactionType;
    if (!isPostReactionTypeCode(type)) {
      throw new BadRequestException('Invalid reaction type');
    }
    await this.assertAuthenticatedViewer(params.postId, params.userId);
    const removed = await this.reactions.removeReaction({
      userId: params.userId,
      postId: params.postId,
      reactionType: type,
    });
    if (removed === 0) {
      throw new NotFoundException('Reaction not found');
    }
  }

  public async listComments(params: {
    readonly postId: string;
    readonly limit: number;
    readonly offset: number;
    readonly viewerUserId: string | null;
  }): Promise<{
    readonly items: CommentWithLikesRow[];
    readonly total: number;
  }> {
    await this.assertPostAccessible(params.postId, params.viewerUserId);
    const page = await this.comments.findCommentsByPostPaginated({
      postId: params.postId,
      limit: params.limit,
      offset: params.offset,
    });
    return { items: page.rows, total: page.total };
  }

  public async createComment(params: {
    readonly userId: string;
    readonly postId: string;
    readonly content: string;
  }): Promise<CommentWithLikesRow> {
    await this.assertAuthenticatedViewer(params.postId, params.userId);
    return this.comments.addComment({
      postId: params.postId,
      userId: params.userId,
      content: params.content,
    });
  }

  public async deleteComment(params: {
    readonly userId: string;
    readonly postId: string;
    readonly commentId: string;
  }): Promise<void> {
    await this.assertAuthenticatedViewer(params.postId, params.userId);
    const row = await this.comments.findCommentById(params.commentId);
    if (!row || row.post_id !== params.postId) {
      throw new NotFoundException('Comment not found');
    }
    if (row.user_id !== params.userId) {
      throw new NotFoundException('Comment not found');
    }
    const deleted = await this.comments.deleteOwnComment({
      commentId: params.commentId,
      userId: params.userId,
    });
    if (deleted === 0) {
      throw new NotFoundException('Comment not found');
    }
  }

  public async likeComment(params: {
    readonly userId: string;
    readonly postId: string;
    readonly commentId: string;
  }): Promise<void> {
    await this.assertAuthenticatedViewer(params.postId, params.userId);
    const row = await this.comments.findCommentById(params.commentId);
    if (!row || row.post_id !== params.postId) {
      throw new NotFoundException('Comment not found');
    }
    await this.commentLikes.addLike({
      userId: params.userId,
      commentId: params.commentId,
    });
  }

  public async unlikeComment(params: {
    readonly userId: string;
    readonly postId: string;
    readonly commentId: string;
  }): Promise<void> {
    await this.assertAuthenticatedViewer(params.postId, params.userId);
    const row = await this.comments.findCommentById(params.commentId);
    if (!row || row.post_id !== params.postId) {
      throw new NotFoundException('Comment not found');
    }
    const removed = await this.commentLikes.removeLike({
      userId: params.userId,
      commentId: params.commentId,
    });
    if (removed === 0) {
      throw new NotFoundException('Like not found');
    }
  }
}
