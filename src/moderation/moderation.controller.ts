import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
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
import { CurrentUser, type AuthUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { BanUserDto } from './dto/ban-user.dto';
import { ListReportsQueryDto } from './dto/list-reports-query.dto';
import { PatchReportDto } from './dto/patch-report.dto';
import {
  BanUserResponseDto,
  ModerationTestResponseDto,
  ReportItemResponseDto,
  ReportListResponseDto,
} from './dto/moderation-response.dto';
import { ModeratorGuard } from './guards/moderator.guard';
import { ModerationService } from './moderation.service';

@ApiTags('moderation')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, ModeratorGuard)
@Controller('moderation')
export class ModerationController {
  constructor(private readonly moderation: ModerationService) {}

  @Get('test')
  @ApiOperation({ summary: 'Smoke test for moderation RBAC stack' })
  @ApiOkResponse({ type: ModerationTestResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  @ApiForbiddenResponse({
    description: 'Нужна роль moderator или admin',
    content: jsonErrorContent({
      notModerator: {
        summary: 'Недостаточно прав',
        value: {
          statusCode: 403,
          message: 'Moderator access required',
          error: 'Forbidden',
        },
      },
    }),
  })
  public getModerationTest(): ModerationTestResponseDto {
    return { ok: true };
  }

  @Get('reports')
  @ApiOperation({ summary: 'List reports (moderator queue)' })
  @ApiOkResponse({ type: ReportListResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  @ApiForbiddenResponse({
    description: 'Нужна роль moderator или admin',
    content: jsonErrorContent({
      notModerator: {
        summary: 'Недостаточно прав',
        value: {
          statusCode: 403,
          message: 'Moderator access required',
          error: 'Forbidden',
        },
      },
    }),
  })
  public listReports(
    @Query() query: ListReportsQueryDto,
  ): Promise<ReportListResponseDto> {
    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;
    return this.moderation.listReports({
      status: query.status,
      limit,
      offset,
    });
  }

  @Patch('reports/:reportId')
  @HttpCode(200)
  @ApiOperation({ summary: 'Update report review status' })
  @ApiOkResponse({ type: ReportItemResponseDto })
  @ApiNotFoundResponse({ description: 'Report not found' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  @ApiForbiddenResponse({
    description: 'Нужна роль moderator или admin',
    content: jsonErrorContent({
      notModerator: {
        summary: 'Недостаточно прав',
        value: {
          statusCode: 403,
          message: 'Moderator access required',
          error: 'Forbidden',
        },
      },
    }),
  })
  public patchReport(
    @CurrentUser() user: AuthUser,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Body() dto: PatchReportDto,
  ): Promise<ReportItemResponseDto> {
    return this.moderation.updateReport({
      moderatorId: user.userId,
      reportId,
      dto,
    });
  }

  @Post('users/:userId/ban')
  @HttpCode(201)
  @ApiOperation({ summary: 'Ban a user (sets suspended status, writes ban row and log)' })
  @ApiCreatedResponse({ type: BanUserResponseDto })
  @ApiNotFoundResponse({ description: 'User not found' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  @ApiForbiddenResponse({
    description: 'Нужна роль moderator или admin',
    content: jsonErrorContent({
      notModerator: {
        summary: 'Недостаточно прав',
        value: {
          statusCode: 403,
          message: 'Moderator access required',
          error: 'Forbidden',
        },
      },
    }),
  })
  public banUser(
    @CurrentUser() user: AuthUser,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: BanUserDto,
  ): Promise<BanUserResponseDto> {
    return this.moderation.banUser({
      moderatorId: user.userId,
      subjectUserId: userId,
      dto,
    });
  }
}
