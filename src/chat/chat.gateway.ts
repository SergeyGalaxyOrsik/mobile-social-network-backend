import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  forwardRef,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { Server, Socket } from 'socket.io';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import {
  ChatDirectService,
  type DirectMessagePayload,
} from './chat-direct.service';
import { DirectChatSendDto } from './dto/direct-chat-send.dto';
import { DirectChatSubscribeDto } from './dto/direct-chat-subscribe.dto';

type ChatSocketData = {
  userId?: string;
};

@Injectable()
@WebSocketGateway({
  namespace: '/chat',
  cors: { origin: true, credentials: true },
})
export class ChatGateway implements OnGatewayConnection {
  @WebSocketServer()
  public server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    @Inject(forwardRef(() => ChatDirectService))
    private readonly chatDirect: ChatDirectService,
  ) {}

  /**
   * Notifies all sockets in the conversation room that a message was removed (e.g. after REST DELETE).
   */
  public notifyDirectMessageDeleted(params: {
    readonly conversation_id: string;
    readonly message_id: string;
  }): void {
    this.server
      .to(ChatGateway.roomForConversation(params.conversation_id))
      .emit('direct:message_deleted', {
        conversation_id: params.conversation_id,
        message_id: params.message_id,
      });
  }

  public async handleConnection(client: Socket): Promise<void> {
    const token = ChatGateway.extractBearerToken(client);
    if (token === null) {
      client.disconnect(true);
      return;
    }
    try {
      const secret = this.config.get<string>(
        'JWT_SECRET',
        'dev-secret-change-me',
      );
      const payload = await this.jwt.verifyAsync<JwtPayload>(token, {
        secret,
      });
      (client.data as ChatSocketData).userId = payload.sub;
    } catch {
      client.disconnect(true);
    }
  }

  @SubscribeMessage('direct:subscribe')
  public async handleDirectSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: unknown,
  ): Promise<{ conversation_id: string }> {
    const userId = (client.data as ChatSocketData).userId;
    if (userId === undefined) {
      throw new WsException({ code: 'unauthorized', message: 'Unauthorized' });
    }
    const dto = await ChatGateway.parseDto(DirectChatSubscribeDto, body);
    try {
      const conversationId = await this.chatDirect.openDirectConversation({
        userId,
        peerUserId: dto.peer_user_id,
      });
      await client.join(ChatGateway.roomForConversation(conversationId));
      return { conversation_id: conversationId };
    } catch (err) {
      throw ChatGateway.toWsException(err);
    }
  }

  @SubscribeMessage('direct:send')
  public async handleDirectSend(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: unknown,
  ): Promise<{ message: DirectMessagePayload }> {
    const userId = (client.data as ChatSocketData).userId;
    if (userId === undefined) {
      throw new WsException({ code: 'unauthorized', message: 'Unauthorized' });
    }
    const dto = await ChatGateway.parseDto(DirectChatSendDto, body);
    try {
      const message = await this.chatDirect.sendDirectMessage({
        senderId: userId,
        peerUserId: dto.peer_user_id,
        body: dto.body ?? '',
        mediaIds: dto.media_ids ?? [],
      });
      await client.join(
        ChatGateway.roomForConversation(message.conversation_id),
      );
      this.server
        .to(ChatGateway.roomForConversation(message.conversation_id))
        .emit('direct:message', message);
      return { message };
    } catch (err) {
      throw ChatGateway.toWsException(err);
    }
  }

  private static roomForConversation(conversationId: string): string {
    return `direct_conv:${conversationId}`;
  }

  private static extractBearerToken(client: Socket): string | null {
    const auth = client.handshake.auth as { token?: unknown } | undefined;
    if (typeof auth?.token === 'string' && auth.token.length > 0) {
      return auth.token;
    }
    const header = client.handshake.headers.authorization;
    if (typeof header === 'string' && header.startsWith('Bearer ')) {
      return header.slice(7);
    }
    return null;
  }

  private static async parseDto<T extends object>(
    cls: new () => T,
    body: unknown,
  ): Promise<T> {
    const dto = plainToInstance(cls, body ?? {});
    const errors = await validate(dto);
    if (errors.length > 0) {
      throw new WsException({
        code: 'validation_error',
        message: 'Invalid payload',
      });
    }
    return dto;
  }

  private static toWsException(err: unknown): WsException {
    if (err instanceof BadRequestException) {
      return new WsException({
        code: 'bad_request',
        message: ChatGateway.httpExceptionMessage(err),
      });
    }
    if (err instanceof ForbiddenException) {
      return new WsException({
        code: 'forbidden',
        message: ChatGateway.httpExceptionMessage(err),
      });
    }
    return new WsException({
      code: 'error',
      message: 'Unexpected error',
    });
  }

  private static httpExceptionMessage(
    err: BadRequestException | ForbiddenException,
  ): string {
    const response = err.getResponse();
    if (typeof response === 'string') {
      return response;
    }
    if (typeof response === 'object' && response !== null) {
      const message = (response as { message?: unknown }).message;
      if (typeof message === 'string') {
        return message;
      }
      if (Array.isArray(message)) {
        return message.map(String).join(', ');
      }
    }
    return err.message;
  }
}
