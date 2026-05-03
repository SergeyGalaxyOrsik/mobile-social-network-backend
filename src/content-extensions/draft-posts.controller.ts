import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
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
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  ErrorExamples,
  jsonErrorContent,
} from '../common/swagger/error-examples';
import { FeedQueryDto } from '../posts/dto/feed-query.dto';
import { PostResponseDto } from '../posts/dto/post-response.dto';
import { CreateDraftPostDto } from './dto/create-draft-post.dto';
import {
  DraftPostResponseDto,
  DraftPostsListResponseDto,
} from './dto/draft-post-response.dto';
import { UpdateDraftPostDto } from './dto/update-draft-post.dto';
import { DraftPostsService } from './draft-posts.service';

@ApiTags('draft-posts')
@Controller('draft-posts')
export class DraftPostsController {
  constructor(private readonly drafts: DraftPostsService) {}

  @Get('admin/test')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Smoke test for draft-posts module' })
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

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Create a draft (not in public feed)' })
  @ApiCreatedResponse({ type: DraftPostResponseDto })
  @ApiBadRequestResponse({
    description: 'Invalid body',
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
  public create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateDraftPostDto,
  ): Promise<DraftPostResponseDto> {
    return this.drafts.createDraft(user.userId, dto);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'List your drafts' })
  @ApiOkResponse({ type: DraftPostsListResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public list(
    @CurrentUser() user: AuthUser,
    @Query() query: FeedQueryDto,
  ): Promise<DraftPostsListResponseDto> {
    return this.drafts.listDrafts(user.userId, query);
  }

  @Get('by-code/:postCode')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Get draft by its stable post_code' })
  @ApiOkResponse({ type: DraftPostResponseDto })
  @ApiNotFoundResponse({ description: 'Draft not found' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public getByCode(
    @CurrentUser() user: AuthUser,
    @Param('postCode') postCode: string,
  ): Promise<DraftPostResponseDto> {
    return this.drafts.getDraftByPostCode(user.userId, postCode);
  }

  @Get(':draftId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Get draft by id' })
  @ApiOkResponse({ type: DraftPostResponseDto })
  @ApiNotFoundResponse({ description: 'Draft not found' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public getById(
    @CurrentUser() user: AuthUser,
    @Param('draftId', ParseUUIDPipe) draftId: string,
  ): Promise<DraftPostResponseDto> {
    return this.drafts.getDraftById(user.userId, draftId);
  }

  @Patch(':draftId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Update a draft' })
  @ApiOkResponse({ type: DraftPostResponseDto })
  @ApiBadRequestResponse({
    description: 'Invalid body',
    content: jsonErrorContent({
      validation: ErrorExamples.badRequestValidation,
    }),
  })
  @ApiNotFoundResponse({ description: 'Draft not found' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public update(
    @CurrentUser() user: AuthUser,
    @Param('draftId', ParseUUIDPipe) draftId: string,
    @Body() dto: UpdateDraftPostDto,
  ): Promise<DraftPostResponseDto> {
    return this.drafts.updateDraft(user.userId, draftId, dto);
  }

  @Delete(':draftId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Delete a draft' })
  @ApiNoContentResponse({ description: 'Draft deleted' })
  @ApiNotFoundResponse({ description: 'Draft not found' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async remove(
    @CurrentUser() user: AuthUser,
    @Param('draftId', ParseUUIDPipe) draftId: string,
  ): Promise<void> {
    await this.drafts.deleteDraft(user.userId, draftId);
  }

  @Post(':draftId/publish')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Publish draft as a real post',
    description:
      'Creates a row in `posts` with a new post_code, then deletes the draft.',
  })
  @ApiOkResponse({ type: PostResponseDto })
  @ApiNotFoundResponse({ description: 'Draft not found' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public publish(
    @CurrentUser() user: AuthUser,
    @Param('draftId', ParseUUIDPipe) draftId: string,
  ): Promise<PostResponseDto> {
    return this.drafts.publishDraft(user.userId, draftId);
  }
}
