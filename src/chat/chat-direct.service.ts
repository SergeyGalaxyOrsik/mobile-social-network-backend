import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import { MediaRepository } from '../media/media.repository';
import { S3Service } from '../storage/s3.service';
import { SocialGraphRepository } from '../social/social-graph.repository';
import { UserBlocksService } from '../social/user-blocks.service';
import {
  ChatDirectRepository,
  type DirectConversationListRow,
  type DirectMessageRow,
} from './chat-direct.repository';
import { ChatGateway } from './chat.gateway';

const DIRECT_MESSAGE_MAX_LENGTH = 4000;
const MAX_CHAT_MEDIA_ATTACHMENTS = 10;

function isPostgresUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: string }).code === '23505'
  );
}

export type DirectMessageMediaItem = {
  readonly media_id: string;
  readonly url: string;
  readonly content_type: string;
};

export type DirectMessagePayload = {
  readonly message_id: string;
  readonly conversation_id: string;
  readonly sender_id: string;
  readonly body: string;
  readonly created_at: string;
  readonly media: readonly DirectMessageMediaItem[];
  /** ISO time when the peer read this message; only set when the viewer is the sender. */
  readonly read_by_peer_at: string | null;
};

export type DirectConversationPayload = {
  readonly conversation_id: string;
  readonly peer_user_id: string;
  readonly last_activity_at: string;
  readonly last_message: DirectMessagePayload | null;
};

@Injectable()
export class ChatDirectService {
  constructor(
    private readonly chatDirect: ChatDirectRepository,
    private readonly userBlocks: UserBlocksService,
    private readonly socialGraph: SocialGraphRepository,
    private readonly mediaRepo: MediaRepository,
    private readonly s3: S3Service,
    @Inject(forwardRef(() => ChatGateway))
    private readonly chatGateway: ChatGateway,
  ) {}

  public normalizeMessageBody(raw: string): string {
    const body = raw.trim();
    if (body.length === 0) {
      throw new BadRequestException('Message body must not be empty');
    }
    if (body.length > DIRECT_MESSAGE_MAX_LENGTH) {
      throw new BadRequestException(
        `Message body must be at most ${DIRECT_MESSAGE_MAX_LENGTH} characters`,
      );
    }
    return body;
  }

  public async requireFriendsForDirectChat(params: {
    readonly userId: string;
    readonly peerUserId: string;
  }): Promise<void> {
    if (params.userId === params.peerUserId) {
      throw new BadRequestException('Cannot chat with yourself');
    }
    const friends = await this.socialGraph.areFriends(
      params.userId,
      params.peerUserId,
    );
    if (!friends) {
      throw new ForbiddenException(
        'Direct chat is only available between friends',
      );
    }
    const blocked = await this.userBlocks.isEitherUserBlockingOther({
      userIdA: params.userId,
      userIdB: params.peerUserId,
    });
    if (blocked) {
      throw new ForbiddenException('Direct chat is not available');
    }
  }

  public async openDirectConversation(params: {
    readonly userId: string;
    readonly peerUserId: string;
  }): Promise<string> {
    await this.requireFriendsForDirectChat({
      userId: params.userId,
      peerUserId: params.peerUserId,
    });
    return this.chatDirect.getOrCreateConversationId({
      userIdA: params.userId,
      userIdB: params.peerUserId,
    });
  }

  public async sendDirectMessage(params: {
    readonly senderId: string;
    readonly peerUserId: string;
    readonly body?: string;
    readonly mediaIds?: readonly string[];
  }): Promise<DirectMessagePayload> {
    const mediaIds = params.mediaIds ?? [];
    const bodyRaw = params.body ?? '';
    let bodyOut: string;
    let mediaRows: readonly {
      readonly media_id: string;
      readonly type: string;
      readonly path: string;
    }[];
    if (mediaIds.length === 0) {
      bodyOut = this.normalizeMessageBody(bodyRaw);
      mediaRows = [];
    } else {
      if (mediaIds.length > MAX_CHAT_MEDIA_ATTACHMENTS) {
        throw new BadRequestException(
          `At most ${MAX_CHAT_MEDIA_ATTACHMENTS} media attachments allowed`,
        );
      }
      const caption = bodyRaw.trim();
      if (caption.length > DIRECT_MESSAGE_MAX_LENGTH) {
        throw new BadRequestException(
          `Caption must be at most ${DIRECT_MESSAGE_MAX_LENGTH} characters`,
        );
      }
      bodyOut = caption;
      mediaRows = await this.loadValidatedChatMedia({
        userId: params.senderId,
        mediaIds,
      });
    }
    const conversationId = await this.openDirectConversation({
      userId: params.senderId,
      peerUserId: params.peerUserId,
    });
    const row =
      mediaIds.length === 0
        ? await this.chatDirect.insertDirectMessage({
            conversationId,
            senderId: params.senderId,
            body: bodyOut,
          })
        : await this.chatDirect.insertDirectMessageWithAttachments({
            conversationId,
            senderId: params.senderId,
            body: bodyOut,
            mediaIds,
          });
    const mediaPayload =
      mediaIds.length === 0
        ? []
        : mediaRows.map((m) => ({
            media_id: m.media_id,
            content_type: m.type,
            url: this.s3.publicUrlForKey(m.path),
          }));
    return ChatDirectService.mapRow(row, mediaPayload);
  }

  public async listDirectMessagesForRest(params: {
    readonly viewerUserId: string;
    readonly peerUserId: string;
    readonly limit: number;
    readonly offset: number;
  }): Promise<{
    readonly items: DirectMessagePayload[];
    readonly total: number;
  }> {
    await this.requireFriendsForDirectChat({
      userId: params.viewerUserId,
      peerUserId: params.peerUserId,
    });
    const conversationId = await this.chatDirect.findConversationIdByUserPair({
      userIdA: params.viewerUserId,
      userIdB: params.peerUserId,
    });
    if (conversationId === null) {
      return { items: [], total: 0 };
    }
    const total =
      await this.chatDirect.countMessagesInConversation(conversationId);
    const rows = await this.chatDirect.listMessagesInConversation({
      conversationId,
      viewerUserId: params.viewerUserId,
      limit: params.limit,
      offset: params.offset,
    });
    const items = await this.hydrateMessages(rows);
    return { items, total };
  }

  public async listConversationsForRest(params: {
    readonly viewerUserId: string;
    readonly limit: number;
    readonly offset: number;
  }): Promise<{
    readonly items: DirectConversationPayload[];
    readonly total: number;
  }> {
    const total = await this.chatDirect.countEligibleConversations(
      params.viewerUserId,
    );
    const rows = await this.chatDirect.listEligibleConversations({
      viewerUserId: params.viewerUserId,
      limit: params.limit,
      offset: params.offset,
    });
    const items = await Promise.all(
      rows.map((r) => this.mapConversationListRow(r)),
    );
    return { items, total };
  }

  public async markDirectMessageReadForRest(params: {
    readonly viewerUserId: string;
    readonly peerUserId: string;
    readonly messageId: string;
  }): Promise<void> {
    await this.requireFriendsForDirectChat({
      userId: params.viewerUserId,
      peerUserId: params.peerUserId,
    });
    const conversationId = await this.chatDirect.findConversationIdByUserPair({
      userIdA: params.viewerUserId,
      userIdB: params.peerUserId,
    });
    if (conversationId === null) {
      throw new NotFoundException('Message not found');
    }
    const updated =
      await this.chatDirect.markMessageReadByRecipientIfInConversation({
        messageId: params.messageId,
        readerUserId: params.viewerUserId,
        conversationId,
      });
    if (!updated) {
      throw new NotFoundException('Message not found');
    }
  }

  public async deleteDirectMessageForViewer(params: {
    readonly viewerUserId: string;
    readonly messageId: string;
  }): Promise<void> {
    const outcome = await this.chatDirect.deleteDirectMessageIfParticipant({
      messageId: params.messageId,
      userId: params.viewerUserId,
    });
    if (!outcome.deleted) {
      throw new NotFoundException('Message not found');
    }
    this.chatGateway.notifyDirectMessageDeleted({
      conversation_id: outcome.conversationId,
      message_id: params.messageId,
    });
  }

  public async blockUser(params: {
    readonly blockerId: string;
    readonly blockedId: string;
  }): Promise<void> {
    if (params.blockerId === params.blockedId) {
      throw new BadRequestException('Cannot block yourself');
    }
    const exists = await this.socialGraph.userExists(params.blockedId);
    if (!exists) {
      throw new NotFoundException('User not found');
    }
    try {
      await this.userBlocks.blockUser({
        blockerId: params.blockerId,
        blockedId: params.blockedId,
      });
    } catch (err) {
      if (isPostgresUniqueViolation(err)) {
        throw new ConflictException('User already blocked');
      }
      throw err;
    }
  }

  public async unblockUser(params: {
    readonly blockerId: string;
    readonly blockedId: string;
  }): Promise<void> {
    const removed = await this.userBlocks.unblockUser({
      blockerId: params.blockerId,
      blockedId: params.blockedId,
    });
    if (!removed) {
      throw new NotFoundException('Block not found');
    }
  }

  public async listBlockedUsersForViewer(blockerId: string): Promise<{
    readonly items: readonly {
      readonly user_id: string;
      readonly blocked_at: string;
    }[];
  }> {
    const rows = await this.userBlocks.listBlockedUsersForBlocker(blockerId);
    return {
      items: rows.map((r) => ({
        user_id: r.blocked_user_id,
        blocked_at: r.created_at.toISOString(),
      })),
    };
  }

  public async createDirectMessageFromRest(params: {
    readonly senderId: string;
    readonly peerUserId: string;
    readonly body?: string;
    readonly mediaIds?: readonly string[];
  }): Promise<DirectMessagePayload> {
    const mediaIds = params.mediaIds ?? [];
    if (mediaIds.length === 0) {
      const body = params.body ?? '';
      if (body.trim().length === 0) {
        throw new BadRequestException(
          'Message must include body or at least one media_id',
        );
      }
    }
    return this.sendDirectMessage({
      senderId: params.senderId,
      peerUserId: params.peerUserId,
      body: params.body,
      mediaIds,
    });
  }

  private async loadValidatedChatMedia(params: {
    readonly userId: string;
    readonly mediaIds: readonly string[];
  }): Promise<
    readonly {
      readonly media_id: string;
      readonly type: string;
      readonly path: string;
    }[]
  > {
    const rows = await this.mediaRepo.findReadyImageVideoMediaForUser({
      userId: params.userId,
      mediaIds: params.mediaIds,
    });
    if (rows.length !== params.mediaIds.length) {
      throw new BadRequestException(
        'One or more media are missing, not ready, or not an image/video',
      );
    }
    return rows;
  }

  private async hydrateMessages(
    rows: readonly DirectMessageRow[],
  ): Promise<DirectMessagePayload[]> {
    if (rows.length === 0) {
      return [];
    }
    const ids = rows.map((r) => r.message_id);
    const att = await this.chatDirect.listAttachmentRowsByMessageIds(ids);
    const byMsg = new Map<string, DirectMessageMediaItem[]>();
    for (const a of att) {
      const item: DirectMessageMediaItem = {
        media_id: a.media_id,
        content_type: a.type,
        url: this.s3.publicUrlForKey(a.path),
      };
      const list = byMsg.get(a.message_id) ?? [];
      list.push(item);
      byMsg.set(a.message_id, list);
    }
    return rows.map((r) =>
      ChatDirectService.mapRow(r, byMsg.get(r.message_id) ?? []),
    );
  }

  private async mapConversationListRow(
    row: DirectConversationListRow,
  ): Promise<DirectConversationPayload> {
    const lastActivity = row.last_created_at ?? row.conv_created_at;
    let lastMessage: DirectMessagePayload | null = null;
    if (
      row.last_message_id !== null &&
      row.last_sender_id !== null &&
      row.last_created_at !== null
    ) {
      const lastBody = row.last_body ?? '';
      const msgRow: DirectMessageRow = {
        message_id: row.last_message_id,
        conversation_id: row.conversation_id,
        sender_id: row.last_sender_id,
        body: lastBody,
        created_at: row.last_created_at,
        peer_read_at: null,
      };
      const hydrated = await this.hydrateMessages([msgRow]);
      lastMessage = hydrated[0] ?? null;
    }
    return {
      conversation_id: row.conversation_id,
      peer_user_id: row.peer_user_id,
      last_activity_at: lastActivity.toISOString(),
      last_message: lastMessage,
    };
  }

  public static mapRow(
    row: DirectMessageRow,
    media: readonly DirectMessageMediaItem[],
  ): DirectMessagePayload {
    return {
      message_id: row.message_id,
      conversation_id: row.conversation_id,
      sender_id: row.sender_id,
      body: row.body,
      created_at: row.created_at.toISOString(),
      media: [...media],
      read_by_peer_at:
        row.peer_read_at === null ? null : row.peer_read_at.toISOString(),
    };
  }
}
