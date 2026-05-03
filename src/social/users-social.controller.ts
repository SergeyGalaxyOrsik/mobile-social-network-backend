import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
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
  ErrorExamples,
  jsonErrorContent,
} from '../common/swagger/error-examples';
import { CurrentUser, type AuthUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateUserReportDto } from './dto/create-user-report.dto';
import { FriendsQueryDto } from './dto/friends-query.dto';
import { PaginationQueryDto } from './dto/pagination-query.dto';
import { ProfilePostsQueryDto } from './dto/profile-posts-query.dto';
import {
  CreateUserReportResponseDto,
  FriendRequestListResponseDto,
  FriendsListResponseDto,
  SendFriendRequestResponseDto,
  UserProfileResponseDto,
  UserSearchResponseDto,
} from './dto/social-response.dto';
import { UserSearchQueryDto } from './dto/user-search-query.dto';
import { SocialService } from './social.service';

@ApiTags('users')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersSocialController {
  constructor(private readonly social: SocialService) {}

  @Get('search')
  @ApiOperation({ summary: 'Fuzzy search users by username (pg_trgm + ILIKE)' })
  @ApiOkResponse({ type: UserSearchResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public searchUsers(
    @CurrentUser() user: AuthUser,
    @Query() query: UserSearchQueryDto,
  ): Promise<UserSearchResponseDto> {
    return this.social.searchUsers({ viewerUserId: user.userId, query });
  }

  @Get('me/friends')
  @ApiOperation({
    summary: 'List friends with search, filters, and sort',
    description:
      'Text search: pg_trgm similarity + ILIKE on username; substring ILIKE on bio. Filters: username prefix, friendship created range.',
  })
  @ApiOkResponse({ type: FriendsListResponseDto })
  @ApiBadRequestResponse({
    description: 'Невалидные query-параметры',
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
  public listFriends(
    @CurrentUser() user: AuthUser,
    @Query() query: FriendsQueryDto,
  ): Promise<FriendsListResponseDto> {
    return this.social.listFriends({ viewerUserId: user.userId, query });
  }

  @Get('me/friend-requests/incoming')
  @ApiOperation({ summary: 'List pending friend requests addressed to the current user' })
  @ApiOkResponse({ type: FriendRequestListResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public listIncoming(
    @CurrentUser() user: AuthUser,
    @Query() query: PaginationQueryDto,
  ): Promise<FriendRequestListResponseDto> {
    return this.social.listIncomingFriendRequests({
      recipientId: user.userId,
      query,
    });
  }

  @Get('me/friend-requests/outgoing')
  @ApiOperation({ summary: 'List pending friend requests sent by the current user' })
  @ApiOkResponse({ type: FriendRequestListResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public listOutgoing(
    @CurrentUser() user: AuthUser,
    @Query() query: PaginationQueryDto,
  ): Promise<FriendRequestListResponseDto> {
    return this.social.listOutgoingFriendRequests({
      requesterId: user.userId,
      query,
    });
  }

  @Post('me/friend-requests/:requestId/accept')
  @HttpCode(204)
  @ApiOperation({ summary: 'Accept an incoming friend request' })
  @ApiNoContentResponse({ description: 'Request accepted; friendship created' })
  @ApiNotFoundResponse({ description: 'Request not found or not pending for this user' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public acceptRequest(
    @CurrentUser() user: AuthUser,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ): Promise<void> {
    return this.social.acceptFriendRequest({
      recipientId: user.userId,
      requestId,
    });
  }

  @Post('me/friend-requests/:requestId/decline')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Decline an incoming friend request',
    description:
      'Declining creates a one-way follow from the original requester to you (subscriber relationship).',
  })
  @ApiNoContentResponse({ description: 'Request declined; requester follows recipient' })
  @ApiNotFoundResponse({ description: 'Request not found or not pending for this user' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public declineRequest(
    @CurrentUser() user: AuthUser,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ): Promise<void> {
    return this.social.declineFriendRequest({
      recipientId: user.userId,
      requestId,
    });
  }

  @Delete('me/friend-requests/:requestId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Cancel an outgoing pending friend request' })
  @ApiNoContentResponse({ description: 'Outgoing request cancelled' })
  @ApiNotFoundResponse({ description: 'Request not found or not cancellable' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public cancelRequest(
    @CurrentUser() user: AuthUser,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ): Promise<void> {
    return this.social.cancelOutgoingFriendRequest({
      requesterId: user.userId,
      requestId,
    });
  }

  @Post(':targetUserId/friend-requests')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Send a friend request to another user',
    description:
      'If the other user already sent you a pending request, the friendship is created immediately (auto-accept).',
  })
  @ApiCreatedResponse({ type: SendFriendRequestResponseDto })
  @ApiNotFoundResponse({ description: 'Target user does not exist' })
  @ApiConflictResponse({
    description: 'Already friends or duplicate pending request',
  })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public sendFriendRequest(
    @CurrentUser() user: AuthUser,
    @Param('targetUserId', ParseUUIDPipe) targetUserId: string,
  ): Promise<SendFriendRequestResponseDto> {
    return this.social.sendFriendRequest({
      requesterId: user.userId,
      targetUserId,
    });
  }

  @Get(':profileUserId/profile')
  @ApiOperation({ summary: 'View a user profile and visible posts' })
  @ApiOkResponse({ type: UserProfileResponseDto })
  @ApiNotFoundResponse({ description: 'User or profile not found' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public getProfile(
    @CurrentUser() user: AuthUser,
    @Param('profileUserId', ParseUUIDPipe) profileUserId: string,
    @Query() query: ProfilePostsQueryDto,
  ): Promise<UserProfileResponseDto> {
    return this.social.getUserProfile({
      viewerUserId: user.userId,
      profileUserId,
      query,
    });
  }

  @Post(':reportedUserId/reports')
  @HttpCode(201)
  @ApiOperation({ summary: 'Report a user' })
  @ApiCreatedResponse({ type: CreateUserReportResponseDto })
  @ApiNotFoundResponse({ description: 'Reported user does not exist' })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public reportUser(
    @CurrentUser() user: AuthUser,
    @Param('reportedUserId', ParseUUIDPipe) reportedUserId: string,
    @Body() dto: CreateUserReportDto,
  ): Promise<CreateUserReportResponseDto> {
    return this.social.createUserReport({
      reporterId: user.userId,
      reportedUserId,
      dto,
    });
  }
}
