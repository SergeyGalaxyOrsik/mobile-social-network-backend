import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  ErrorExamples,
  jsonErrorContent,
} from '../common/swagger/error-examples';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator';
import { CurrentUserOptional } from '../auth/decorators/current-user-optional.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { CommentResponseDto } from './dto/comment-response.dto';
import { CommentsListResponseDto } from './dto/comments-list-response.dto';
import { CreateCommentDto } from './dto/create-comment.dto';
import { CreatePostReactionDto } from './dto/create-post-reaction.dto';
import { FeedQueryDto } from './dto/feed-query.dto';
import { ReactionDeleteQueryDto } from './dto/reaction-delete-query.dto';
import type { CommentWithLikesRow } from './post-comments.repository';
import { PostsEngagementService } from './posts-engagement.service';

@ApiTags('posts')
@Controller('posts')
export class PostsEngagementController {
  constructor(private readonly engagement: PostsEngagementService) {}

  private mapComment(row: CommentWithLikesRow): CommentResponseDto {
    return {
      comment_id: row.comment_id,
      post_id: row.post_id,
      user_id: row.user_id,
      content: row.content,
      created_at: row.created_at,
      updated_at: row.updated_at,
      likes_count: row.likes_count,
    };
  }

  @Post(':postId/comments/:commentId/likes')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Like a comment' })
  @ApiNoContentResponse({ description: 'Like recorded' })
  @ApiNotFoundResponse({
    description: 'Post, comment, or like target not found',
  })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async likeComment(
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    await this.engagement.likeComment({
      userId: user.userId,
      postId,
      commentId,
    });
  }

  @Delete(':postId/comments/:commentId/likes')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Remove like from a comment' })
  @ApiNoContentResponse({ description: 'Like removed' })
  @ApiNotFoundResponse({
    description: 'Post, comment, or like not found',
  })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async unlikeComment(
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    await this.engagement.unlikeComment({
      userId: user.userId,
      postId,
      commentId,
    });
  }

  @Get(':postId/comments')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: 'List comments on a post' })
  @ApiOkResponse({ type: CommentsListResponseDto })
  @ApiBadRequestResponse({
    description: 'Невалидные query-параметры',
    content: jsonErrorContent({
      validation: ErrorExamples.badRequestValidation,
    }),
  })
  @ApiNotFoundResponse({
    description: 'Post not found or not visible',
  })
  public async listComments(
    @Param('postId', ParseUUIDPipe) postId: string,
    @Query() query: FeedQueryDto,
    @CurrentUserOptional() user: AuthUser | undefined,
  ): Promise<CommentsListResponseDto> {
    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;
    const { items, total } = await this.engagement.listComments({
      postId,
      limit,
      offset,
      viewerUserId: user?.userId ?? null,
    });
    return {
      items: items.map((r) => this.mapComment(r)),
      total,
    };
  }

  @Post(':postId/comments')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Add a comment' })
  @ApiCreatedResponse({ type: CommentResponseDto })
  @ApiBadRequestResponse({
    description: 'Невалидное тело запроса',
    content: jsonErrorContent({
      validation: ErrorExamples.badRequestValidation,
    }),
  })
  @ApiNotFoundResponse({
    description: 'Post not found or not visible',
  })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async createComment(
    @Param('postId', ParseUUIDPipe) postId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateCommentDto,
  ): Promise<CommentResponseDto> {
    const row = await this.engagement.createComment({
      userId: user.userId,
      postId,
      content: dto.content,
    });
    return this.mapComment(row);
  }

  @Delete(':postId/comments/:commentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Delete own comment' })
  @ApiNoContentResponse({ description: 'Comment deleted' })
  @ApiNotFoundResponse({
    description: 'Comment not found',
  })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async deleteComment(
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    await this.engagement.deleteComment({
      userId: user.userId,
      postId,
      commentId,
    });
  }

  @Post(':postId/reactions')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Add a reaction to a post',
    description:
      'Supported reaction types: like, love, laugh, sad, wow, angry. Same user may hold multiple different types per post (PK includes reaction_type).',
  })
  @ApiNoContentResponse({ description: 'Reaction recorded' })
  @ApiBadRequestResponse({
    description: 'Невалидное тело запроса',
    content: jsonErrorContent({
      validation: ErrorExamples.badRequestValidation,
    }),
  })
  @ApiNotFoundResponse({
    description: 'Post not found or not visible',
  })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async addReaction(
    @Param('postId', ParseUUIDPipe) postId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePostReactionDto,
  ): Promise<void> {
    await this.engagement.addPostReaction({
      userId: user.userId,
      postId,
      reactionType: dto.reaction_type ?? 'like',
    });
  }

  @Delete(':postId/reactions')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Remove own reaction from a post' })
  @ApiNoContentResponse({ description: 'Reaction removed' })
  @ApiNotFoundResponse({
    description: 'Post or reaction not found',
  })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async removeReaction(
    @Param('postId', ParseUUIDPipe) postId: string,
    @CurrentUser() user: AuthUser,
    @Query() query: ReactionDeleteQueryDto,
  ): Promise<void> {
    await this.engagement.removePostReaction({
      userId: user.userId,
      postId,
      reactionType: query.reaction_type ?? 'like',
    });
  }
}
