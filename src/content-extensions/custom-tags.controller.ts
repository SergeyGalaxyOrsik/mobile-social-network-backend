import {
  Body,
  Controller,
  Delete,
  Get,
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
  ApiConflictResponse,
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
import { CustomTagsService } from './custom-tags.service';
import { CreateCustomTagDto } from './dto/create-custom-tag.dto';
import {
  CustomTagResponseDto,
  CustomTagsListResponseDto,
} from './dto/custom-tag-response.dto';
import { UpdateCustomTagDto } from './dto/update-custom-tag.dto';

@ApiTags('custom-tags')
@Controller('custom-tags')
export class CustomTagsController {
  constructor(private readonly tags: CustomTagsService) {}

  @Get('admin/test')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Smoke test for custom-tags module' })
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
  @ApiOperation({ summary: 'List your custom tags' })
  @ApiOkResponse({ type: CustomTagsListResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public list(
    @CurrentUser() user: AuthUser,
    @Query() query: FeedQueryDto,
  ): Promise<CustomTagsListResponseDto> {
    return this.tags.listTags(user.userId, query);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Create a custom tag' })
  @ApiCreatedResponse({ type: CustomTagResponseDto })
  @ApiConflictResponse({ description: 'Duplicate name for this user' })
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
    @Body() dto: CreateCustomTagDto,
  ): Promise<CustomTagResponseDto> {
    return this.tags.createTag(user.userId, dto);
  }

  @Patch(':tagId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Rename a custom tag' })
  @ApiOkResponse({ type: CustomTagResponseDto })
  @ApiNotFoundResponse({ description: 'Tag not found' })
  @ApiConflictResponse({ description: 'Duplicate name for this user' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public update(
    @CurrentUser() user: AuthUser,
    @Param('tagId', ParseUUIDPipe) tagId: string,
    @Body() dto: UpdateCustomTagDto,
  ): Promise<CustomTagResponseDto> {
    return this.tags.updateTag(user.userId, tagId, dto);
  }

  @Delete(':tagId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Delete a custom tag' })
  @ApiNoContentResponse({ description: 'Tag deleted' })
  @ApiNotFoundResponse({ description: 'Tag not found' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async remove(
    @CurrentUser() user: AuthUser,
    @Param('tagId', ParseUUIDPipe) tagId: string,
  ): Promise<void> {
    await this.tags.deleteTag(user.userId, tagId);
  }
}
