import {
  Body,
  Controller,
  Get,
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
import { CurrentUserOptional } from '../auth/decorators/current-user-optional.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { CreatePostDto } from './dto/create-post.dto';
import { FeedQueryDto } from './dto/feed-query.dto';
import { FeedResponseDto } from './dto/feed-response.dto';
import { PostsSearchQueryDto } from './dto/posts-search-query.dto';
import { PostResponseDto } from './dto/post-response.dto';
import { PostsService } from './posts.service';

@ApiTags('posts')
@Controller('posts')
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Get()
  @ApiOperation({ summary: 'Public post feed (newest first)' })
  @ApiOkResponse({ type: FeedResponseDto })
  @ApiBadRequestResponse({
    description: 'Невалидные query-параметры',
    content: jsonErrorContent({
      validation: ErrorExamples.badRequestValidation,
    }),
  })
  getFeed(@Query() query: FeedQueryDto) {
    return this.posts.getFeed(query);
  }

  @Get('search')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: 'Search posts (fuzzy content via pg_trgm), filter, sort',
    description:
      'Without JWT: only public posts. With JWT: public, your own (any visibility), and followers-only posts when you follow or are friends with the author.',
  })
  @ApiOkResponse({ type: FeedResponseDto })
  @ApiBadRequestResponse({
    description: 'Невалидные query-параметры',
    content: jsonErrorContent({
      validation: ErrorExamples.badRequestValidation,
    }),
  })
  searchPosts(
    @Query() query: PostsSearchQueryDto,
    @CurrentUserOptional() user: AuthUser | undefined,
  ) {
    return this.posts.searchPosts(query, user?.userId ?? null);
  }

  @Get('hashtag/:hashtag')
  @ApiOperation({
    summary: 'Public posts with a given hashtag (newest first)',
    description:
      'Tag in the path is normalized (case-insensitive). Optional leading `#` may appear inside the URL-encoded segment. Returns only public posts.',
  })
  @ApiOkResponse({ type: FeedResponseDto })
  @ApiBadRequestResponse({
    description: 'Invalid hashtag path segment',
    content: jsonErrorContent({
      invalidHashtag: ErrorExamples.badRequestHashtag,
    }),
  })
  getFeedByHashtag(
    @Param('hashtag') hashtag: string,
    @Query() query: FeedQueryDto,
  ) {
    return this.posts.getFeedByHashtag(hashtag, query);
  }

  @Get(':postId')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: 'Get post by id' })
  @ApiOkResponse({ type: PostResponseDto })
  @ApiNotFoundResponse({ description: 'Post not found or not visible' })
  getPostById(
    @Param('postId', ParseUUIDPipe) postId: string,
    @CurrentUserOptional() user: AuthUser | undefined,
  ) {
    return this.posts.getPostById(postId, user?.userId ?? null);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Create a post' })
  @ApiCreatedResponse({ type: PostResponseDto })
  @ApiBadRequestResponse({
    description: 'Невалидное тело запроса',
    content: jsonErrorContent({
      validation: ErrorExamples.badRequestValidation,
    }),
  })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreatePostDto) {
    return this.posts.create(user.userId, dto);
  }
}
