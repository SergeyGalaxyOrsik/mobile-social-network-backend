import {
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
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  ErrorExamples,
  jsonErrorContent,
} from '../common/swagger/error-examples';
import { FeedQueryDto } from '../posts/dto/feed-query.dto';
import { CustomTagsService } from './custom-tags.service';
import { SavedPostsListResponseDto } from './dto/saved-post-item-response.dto';
import { SavedPostsService } from './saved-posts.service';

@ApiTags('saved-posts')
@Controller('saved-posts')
export class SavedPostsController {
  constructor(
    private readonly savedPosts: SavedPostsService,
    private readonly customTags: CustomTagsService,
  ) {}

  @Get('admin/test')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Smoke test for saved-posts module' })
  @ApiOkResponse({ schema: { example: { ok: true } } })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public adminTest(): { ok: boolean } {
    return { ok: true };
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'List saved posts visible to you (newest bookmark first)',
  })
  @ApiOkResponse({ type: SavedPostsListResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public list(
    @CurrentUser() user: AuthUser,
    @Query() query: FeedQueryDto,
  ): Promise<SavedPostsListResponseDto> {
    return this.savedPosts.listSavedPosts(user.userId, query);
  }

  @Post(':postId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Save a post' })
  @ApiNoContentResponse({ description: 'Post saved' })
  @ApiNotFoundResponse({ description: 'Post not found or not visible' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async save(
    @CurrentUser() user: AuthUser,
    @Param('postId', ParseUUIDPipe) postId: string,
  ): Promise<void> {
    await this.savedPosts.savePost(user.userId, postId);
  }

  @Delete(':postId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Remove a saved post' })
  @ApiNoContentResponse({ description: 'Removed from saved' })
  @ApiNotFoundResponse({ description: 'Bookmark not found' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async unsave(
    @CurrentUser() user: AuthUser,
    @Param('postId', ParseUUIDPipe) postId: string,
  ): Promise<void> {
    await this.savedPosts.unsavePost(user.userId, postId);
  }

  @Post(':postId/tags/:tagId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Attach a custom tag to a saved post' })
  @ApiNoContentResponse({ description: 'Tag attached' })
  @ApiNotFoundResponse({ description: 'Tag or saved post not found' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async assignTag(
    @CurrentUser() user: AuthUser,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('tagId', ParseUUIDPipe) tagId: string,
  ): Promise<void> {
    await this.customTags.assignTagToSavedPost({
      userId: user.userId,
      postId,
      tagId,
    });
  }

  @Delete(':postId/tags/:tagId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Remove a custom tag from a saved post' })
  @ApiNoContentResponse({ description: 'Tag removed from saved post' })
  @ApiNotFoundResponse({ description: 'Assignment not found' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async removeTag(
    @CurrentUser() user: AuthUser,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('tagId', ParseUUIDPipe) tagId: string,
  ): Promise<void> {
    await this.customTags.removeTagFromSavedPost({
      userId: user.userId,
      postId,
      tagId,
    });
  }
}
