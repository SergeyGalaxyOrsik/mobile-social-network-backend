import {
  Controller,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUserOptional } from '../auth/decorators/current-user-optional.decorator';
import type { AuthUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import {
  ErrorExamples,
  jsonErrorContent,
} from '../common/swagger/error-examples';
import { ContentViewsService } from './content-views.service';
import { RecordViewResponseDto } from './dto/record-view-response.dto';

@ApiTags('posts')
@Controller('posts')
export class PostViewsController {
  constructor(private readonly views: ContentViewsService) {}

  @Post('admin/test-views')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Smoke test for post views recording' })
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

  @Post(':postId/views')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: 'Record a post view',
    description:
      'With JWT: upserts a deduped row in content_views. Without JWT: only public posts return distinct_viewers; nothing is stored.',
  })
  @ApiOkResponse({ type: RecordViewResponseDto })
  @ApiNotFoundResponse({ description: 'Post not found or not visible' })
  public recordView(
    @Param('postId', ParseUUIDPipe) postId: string,
    @CurrentUserOptional() user: AuthUser | undefined,
  ): Promise<RecordViewResponseDto> {
    return this.views.recordView({
      postId,
      viewerUserId: user?.userId ?? null,
    });
  }
}
