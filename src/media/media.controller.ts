import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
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
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator';
import { CompleteUploadDto } from './dto/complete-upload.dto';
import { InitUploadDto } from './dto/init-upload.dto';
import { InitUploadResponseDto } from './dto/init-upload-response.dto';
import { PartPresignResponseDto } from './dto/part-presign-response.dto';
import { MediaService } from './media.service';

@ApiTags('media')
@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Get('admin/test')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Smoke test for media module' })
  @ApiOkResponse({ schema: { example: { ok: true } } })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  adminTest(): { ok: boolean } {
    return { ok: true };
  }

  @Post('upload/init')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Start upload: returns presigned single PUT or multipart metadata',
  })
  @ApiCreatedResponse({ type: InitUploadResponseDto })
  @ApiBadRequestResponse({
    description: 'Невалидное тело или неподдерживаемый тип',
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
  initUpload(
    @CurrentUser() user: AuthUser,
    @Body() dto: InitUploadDto,
  ): Promise<InitUploadResponseDto> {
    return this.media.initUpload(user.userId, dto);
  }

  @Get(':mediaId/multipart/parts/:partNumber/presign')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Presigned URL for one multipart part (multipart uploads only)',
  })
  @ApiOkResponse({ type: PartPresignResponseDto })
  @ApiNotFoundResponse({
    description: 'Медиа не найдено или не в статусе ожидания',
  })
  @ApiBadRequestResponse({
    description: 'Не multipart или неверный номер части',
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
  presignPart(
    @CurrentUser() user: AuthUser,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
    @Param('partNumber', ParseIntPipe) partNumber: number,
  ): Promise<PartPresignResponseDto> {
    return this.media.getPartPresignUrl(user.userId, mediaId, partNumber);
  }

  @Post(':mediaId/complete')
  @HttpCode(204)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary:
      'Finalize upload (HeadObject for single; CompleteMultipart for multipart)',
  })
  @ApiNoContentResponse({ description: 'Медиа готово к прикреплению к посту' })
  @ApiNotFoundResponse({
    description: 'Медиа не найдено или уже завершено',
  })
  @ApiBadRequestResponse({
    description: 'Неверные части или размер не совпал',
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
  completeUpload(
    @CurrentUser() user: AuthUser,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
    @Body() dto: CompleteUploadDto,
  ): Promise<void> {
    return this.media.completeUpload(user.userId, mediaId, dto);
  }

  @Delete(':mediaId/upload')
  @HttpCode(204)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: 'Abort pending upload (multipart abort on S3 when applicable)',
  })
  @ApiNoContentResponse({ description: 'Загрузка отменена' })
  @ApiNotFoundResponse({
    description: 'Медиа не найдено или не в ожидании',
  })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  abortUpload(
    @CurrentUser() user: AuthUser,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
  ): Promise<void> {
    return this.media.abortUpload(user.userId, mediaId);
  }
}
