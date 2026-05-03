import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import {
  ErrorExamples,
  jsonErrorContent,
} from '../common/swagger/error-examples';
import { executeBuildAuthRequestMeta } from '../common/http/auth-request-meta.builder';
import { AuthService } from './auth.service';
import {
  AuthTokensResponseDto,
  AuthUserViewDto,
} from './dto/auth-response.dto';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenBodyDto } from './dto/refresh-token-body.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import {
  CurrentUser,
  type AuthUser,
} from './decorators/current-user.decorator';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @ApiOperation({ summary: 'Register (avatar is generated and stored in S3)' })
  @ApiCreatedResponse({ type: AuthTokensResponseDto })
  @ApiBadRequestResponse({
    description: 'Невалидные данные (валидация DTO)',
    content: jsonErrorContent({
      validation: ErrorExamples.badRequestValidation,
      unknownField: ErrorExamples.badRequestWhitelist,
    }),
  })
  @ApiConflictResponse({
    description: 'Email или username уже заняты',
    content: jsonErrorContent({
      emailTaken: ErrorExamples.conflictEmail,
      usernameTaken: ErrorExamples.conflictUsername,
      uniqueViolation: ErrorExamples.conflictUnique,
    }),
  })
  register(@Body() dto: RegisterDto, @Req() req: Request) {
    return this.auth.register(dto, executeBuildAuthRequestMeta(req));
  }

  @Post('login')
  @ApiOperation({ summary: 'Login with email and password' })
  @ApiOkResponse({ type: AuthTokensResponseDto })
  @ApiBadRequestResponse({
    description: 'Невалидные данные',
    content: jsonErrorContent({
      validation: ErrorExamples.badRequestValidation,
    }),
  })
  @ApiUnauthorizedResponse({
    description: 'Неверный email или пароль',
    content: jsonErrorContent({
      invalidCredentials: ErrorExamples.unauthorizedCredentials,
    }),
  })
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.auth.login(dto, executeBuildAuthRequestMeta(req));
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Rotate refresh token and issue a new access token' })
  @ApiOkResponse({ type: AuthTokensResponseDto })
  @ApiBadRequestResponse({
    description: 'Невалидные данные',
    content: jsonErrorContent({
      validation: ErrorExamples.badRequestValidation,
    }),
  })
  @ApiUnauthorizedResponse({
    description: 'Невалидный или просроченный refresh token',
    content: jsonErrorContent({
      invalidRefresh: ErrorExamples.unauthorizedCredentials,
    }),
  })
  refresh(@Body() dto: RefreshTokenBodyDto) {
    return this.auth.refresh(dto);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Revoke refresh session (idempotent; unknown tokens are ignored)',
  })
  @ApiBadRequestResponse({
    description: 'Невалидные данные',
    content: jsonErrorContent({
      validation: ErrorExamples.badRequestValidation,
    }),
  })
  @ApiNoContentResponse({
    description: 'Сессия отозвана или токен неизвестен',
  })
  logout(@Body() dto: RefreshTokenBodyDto): Promise<void> {
    return this.auth.logout(dto);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Current user profile (JWT)' })
  @ApiOkResponse({ type: AuthUserViewDto })
  @ApiUnauthorizedResponse({
    description: 'Нет или невалидный JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.getProfile(user.userId);
  }
}
