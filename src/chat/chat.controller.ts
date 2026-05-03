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
  ApiForbiddenResponse,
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
import { ChatDirectService } from './chat-direct.service';
import { CreateDirectBlockDto } from './dto/create-direct-block.dto';
import { CreateDirectMessageDto } from './dto/create-direct-message.dto';
import { DirectBlocksListResponseDto } from './dto/direct-blocks-list-response.dto';
import { DirectChatMessagesQueryDto } from './dto/direct-chat-messages-query.dto';
import { DirectConversationsListResponseDto } from './dto/direct-conversations-list-response.dto';
import { DirectConversationsQueryDto } from './dto/direct-conversations-query.dto';
import { DirectMessageItemDto } from './dto/direct-message-item.dto';
import { DirectMessagesListResponseDto } from './dto/direct-messages-list-response.dto';
import { DirectMarkMessageReadQueryDto } from './dto/direct-mark-message-read-query.dto';

@ApiTags('chat')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('chat/direct')
export class ChatController {
  constructor(private readonly chatDirect: ChatDirectService) {}

  @Get('admin/test')
  @ApiOperation({ summary: 'Smoke test for chat module' })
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

  @Get('conversations')
  @ApiOperation({
    summary: 'List direct chats with friends',
    description:
      'Conversations with mutual friends only; blocked users excluded. Sorted by last activity (message or conversation creation).',
  })
  @ApiOkResponse({ type: DirectConversationsListResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async listConversations(
    @CurrentUser() user: AuthUser,
    @Query() query: DirectConversationsQueryDto,
  ): Promise<DirectConversationsListResponseDto> {
    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;
    return (await this.chatDirect.listConversationsForRest({
      viewerUserId: user.userId,
      limit,
      offset,
    })) as DirectConversationsListResponseDto;
  }

  @Post('messages')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Send a direct message (REST)',
    description:
      'Upload media via POST /media multipart flow first; pass ready media UUIDs in media_ids. Image/* and video/* only.',
  })
  @ApiCreatedResponse({ type: DirectMessageItemDto })
  @ApiBadRequestResponse({
    description: 'Невалидное тело или медиа',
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
  @ApiForbiddenResponse({
    description: 'Не друзья или блокировка',
    content: jsonErrorContent({
      forbidden: {
        summary: 'Чат недоступен',
        value: {
          statusCode: 403,
          message: 'Direct chat is not available',
          error: 'Forbidden',
        },
      },
    }),
  })
  public async createDirectMessage(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateDirectMessageDto,
  ): Promise<DirectMessageItemDto> {
    return (await this.chatDirect.createDirectMessageFromRest({
      senderId: user.userId,
      peerUserId: dto.peer_user_id,
      body: dto.body,
      mediaIds: dto.media_ids,
    })) as DirectMessageItemDto;
  }

  @Get('messages')
  @ApiOperation({
    summary: 'List direct (1:1) messages with a friend',
    description:
      'Messages are ordered from newest to oldest. Empty list if no conversation exists yet.',
  })
  @ApiOkResponse({ type: DirectMessagesListResponseDto })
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
  @ApiForbiddenResponse({
    description: 'Пользователь не в друзьях или заблокирован',
    content: jsonErrorContent({
      notFriends: {
        summary: 'Чат недоступен',
        value: {
          statusCode: 403,
          message: 'Direct chat is only available between friends',
          error: 'Forbidden',
        },
      },
    }),
  })
  public async listDirectMessages(
    @CurrentUser() user: AuthUser,
    @Query() query: DirectChatMessagesQueryDto,
  ): Promise<DirectMessagesListResponseDto> {
    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;
    return (await this.chatDirect.listDirectMessagesForRest({
      viewerUserId: user.userId,
      peerUserId: query.peer_user_id,
      limit,
      offset,
    })) as DirectMessagesListResponseDto;
  }

  @Post('messages/:messageId/read')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Mark a direct message as read',
    description:
      'Sets `read_at` on the recipient receipt row created when the message was sent. Caller must be the recipient (not the sender).',
  })
  @ApiNoContentResponse({ description: 'Receipt updated' })
  @ApiNotFoundResponse({
    description: 'Сообщение не найдено или вы не получатель',
    content: jsonErrorContent({
      notFound: {
        summary: 'Нет сообщения',
        value: {
          statusCode: 404,
          message: 'Message not found',
          error: 'Not Found',
        },
      },
    }),
  })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  @ApiForbiddenResponse({
    description: 'Не друзья или блокировка',
    content: jsonErrorContent({
      forbidden: {
        summary: 'Чат недоступен',
        value: {
          statusCode: 403,
          message: 'Direct chat is only available between friends',
          error: 'Forbidden',
        },
      },
    }),
  })
  public async markDirectMessageRead(
    @CurrentUser() user: AuthUser,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Query() query: DirectMarkMessageReadQueryDto,
  ): Promise<void> {
    await this.chatDirect.markDirectMessageReadForRest({
      viewerUserId: user.userId,
      peerUserId: query.peer_user_id,
      messageId,
    });
  }

  @Delete('messages/:messageId')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete a direct message',
    description:
      'Any participant of the conversation may delete the message (hard delete). Other clients in the chat WebSocket room receive `direct:message_deleted`.',
  })
  @ApiNoContentResponse({ description: 'Удалено' })
  @ApiNotFoundResponse({
    description: 'Сообщение не найдено или нет доступа',
    content: jsonErrorContent({
      notFound: {
        summary: 'Нет сообщения',
        value: {
          statusCode: 404,
          message: 'Message not found',
          error: 'Not Found',
        },
      },
    }),
  })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async deleteDirectMessage(
    @CurrentUser() user: AuthUser,
    @Param('messageId', ParseUUIDPipe) messageId: string,
  ): Promise<void> {
    await this.chatDirect.deleteDirectMessageForViewer({
      viewerUserId: user.userId,
      messageId,
    });
  }

  @Get('blocks')
  @ApiOperation({ summary: 'List users blocked by the current user' })
  @ApiOkResponse({ type: DirectBlocksListResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async listBlocks(
    @CurrentUser() user: AuthUser,
  ): Promise<DirectBlocksListResponseDto> {
    return (await this.chatDirect.listBlockedUsersForViewer(
      user.userId,
    )) as DirectBlocksListResponseDto;
  }

  @Post('blocks')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Block a user (direct chat stops in both directions)',
  })
  @ApiCreatedResponse({
    schema: { example: { ok: true } },
    description: 'Пользователь заблокирован',
  })
  @ApiBadRequestResponse({
    description: 'Нельзя заблокировать себя',
    content: jsonErrorContent({
      validation: ErrorExamples.badRequestValidation,
    }),
  })
  @ApiConflictResponse({
    description: 'Уже в чёрном списке',
    content: jsonErrorContent({
      dup: {
        summary: 'Дубликат',
        value: {
          statusCode: 409,
          message: 'User already blocked',
          error: 'Conflict',
        },
      },
    }),
  })
  @ApiNotFoundResponse({
    description: 'Пользователь не найден',
    content: jsonErrorContent({
      notFound: {
        summary: 'Нет пользователя',
        value: {
          statusCode: 404,
          message: 'User not found',
          error: 'Not Found',
        },
      },
    }),
  })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async createBlock(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateDirectBlockDto,
  ): Promise<{ ok: true }> {
    await this.chatDirect.blockUser({
      blockerId: user.userId,
      blockedId: dto.blocked_user_id,
    });
    return { ok: true };
  }

  @Delete('blocks/:blockedUserId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Unblock a user' })
  @ApiNoContentResponse({ description: 'Блок снят' })
  @ApiNotFoundResponse({
    description: 'Запись блокировки не найдена',
    content: jsonErrorContent({
      notFound: {
        summary: 'Нет блока',
        value: {
          statusCode: 404,
          message: 'Block not found',
          error: 'Not Found',
        },
      },
    }),
  })
  @ApiUnauthorizedResponse({
    description: 'Требуется JWT',
    content: jsonErrorContent({
      missingOrInvalidToken: ErrorExamples.unauthorizedJwt,
    }),
  })
  public async deleteBlock(
    @CurrentUser() user: AuthUser,
    @Param('blockedUserId', ParseUUIDPipe) blockedUserId: string,
  ): Promise<void> {
    await this.chatDirect.unblockUser({
      blockerId: user.userId,
      blockedId: blockedUserId,
    });
  }
}
