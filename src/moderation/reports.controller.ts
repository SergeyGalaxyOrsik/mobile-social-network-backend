import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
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
import { CreateReportDto } from './dto/create-report.dto';
import { CreateReportResponseDto } from './dto/moderation-response.dto';
import { ReportsService } from './reports.service';

@ApiTags('reports')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Create a report (user, post, or comment target)',
  })
  @ApiCreatedResponse({ type: CreateReportResponseDto })
  @ApiBadRequestResponse({
    description: 'Invalid payload or reason',
    content: jsonErrorContent({
      selfReport: {
        summary: 'Нельзя пожаловаться на себя (user target)',
        value: {
          statusCode: 400,
          message: 'Cannot report yourself',
          error: 'Bad Request',
        },
      },
    }),
  })
  @ApiNotFoundResponse({
    description: 'Target user, post, or comment does not exist',
  })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public createReport(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateReportDto,
  ): Promise<CreateReportResponseDto> {
    return this.reports.createReport({ reporterId: user.userId, dto });
  }
}
