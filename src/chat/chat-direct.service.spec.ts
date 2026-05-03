import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { MediaRepository } from '../media/media.repository';
import { S3Service } from '../storage/s3.service';
import { SocialGraphRepository } from '../social/social-graph.repository';
import { UserBlocksService } from '../social/user-blocks.service';
import { ChatDirectRepository } from './chat-direct.repository';
import { ChatDirectService } from './chat-direct.service';
import { ChatGateway } from './chat.gateway';

describe('ChatDirectService', () => {
  let service: ChatDirectService;
  let chatRepo: {
    findConversationIdByUserPair: jest.Mock;
    getOrCreateConversationId: jest.Mock;
    insertDirectMessage: jest.Mock;
    insertDirectMessageWithAttachments: jest.Mock;
    countMessagesInConversation: jest.Mock;
    listMessagesInConversation: jest.Mock;
    deleteDirectMessageIfParticipant: jest.Mock;
  };
  let userBlocks: {
    isEitherUserBlockingOther: jest.Mock;
    blockUser: jest.Mock;
    unblockUser: jest.Mock;
    listBlockedUsersForBlocker: jest.Mock;
  };
  let socialGraph: { areFriends: jest.Mock; userExists: jest.Mock };
  let mediaRepo: { findReadyImageVideoMediaForUser: jest.Mock };
  let s3: { publicUrlForKey: jest.Mock };
  let chatGateway: { notifyDirectMessageDeleted: jest.Mock };

  beforeEach(async () => {
    chatRepo = {
      findConversationIdByUserPair: jest.fn(),
      getOrCreateConversationId: jest.fn(),
      insertDirectMessage: jest.fn(),
      insertDirectMessageWithAttachments: jest.fn(),
      countMessagesInConversation: jest.fn(),
      listMessagesInConversation: jest.fn(),
      deleteDirectMessageIfParticipant: jest.fn(),
    };
    userBlocks = {
      isEitherUserBlockingOther: jest.fn().mockResolvedValue(false),
      blockUser: jest.fn().mockResolvedValue(undefined),
      unblockUser: jest.fn().mockResolvedValue(true),
      listBlockedUsersForBlocker: jest.fn().mockResolvedValue([]),
    };
    socialGraph = { areFriends: jest.fn(), userExists: jest.fn() };
    mediaRepo = { findReadyImageVideoMediaForUser: jest.fn() };
    s3 = {
      publicUrlForKey: jest.fn((k: string) => `https://cdn.example/${k}`),
    };
    chatGateway = { notifyDirectMessageDeleted: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ChatDirectService,
        { provide: ChatDirectRepository, useValue: chatRepo },
        { provide: UserBlocksService, useValue: userBlocks },
        { provide: SocialGraphRepository, useValue: socialGraph },
        { provide: MediaRepository, useValue: mediaRepo },
        { provide: S3Service, useValue: s3 },
        { provide: ChatGateway, useValue: chatGateway },
      ],
    }).compile();
    service = module.get(ChatDirectService);
  });

  it('normalizeMessageBody rejects whitespace-only', () => {
    expect(() => service.normalizeMessageBody('   \n')).toThrow(
      BadRequestException,
    );
  });

  it('requireFriendsForDirectChat rejects self', async () => {
    await expect(
      service.requireFriendsForDirectChat({
        userId: 'a0000000-0000-4000-8000-000000000001',
        peerUserId: 'a0000000-0000-4000-8000-000000000001',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('requireFriendsForDirectChat rejects non-friends', async () => {
    socialGraph.areFriends.mockResolvedValue(false);
    await expect(
      service.requireFriendsForDirectChat({
        userId: 'a0000000-0000-4000-8000-000000000001',
        peerUserId: 'b0000000-0000-4000-8000-000000000002',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('requireFriendsForDirectChat rejects when blocked', async () => {
    socialGraph.areFriends.mockResolvedValue(true);
    userBlocks.isEitherUserBlockingOther.mockResolvedValue(true);
    await expect(
      service.requireFriendsForDirectChat({
        userId: 'a0000000-0000-4000-8000-000000000001',
        peerUserId: 'b0000000-0000-4000-8000-000000000002',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('sendDirectMessage inserts text-only and maps row', async () => {
    socialGraph.areFriends.mockResolvedValue(true);
    chatRepo.getOrCreateConversationId.mockResolvedValue(
      'c0000000-0000-4000-8000-000000000003',
    );
    const createdAt = new Date('2026-04-22T10:00:00.000Z');
    chatRepo.insertDirectMessage.mockResolvedValue({
      message_id: 'd0000000-0000-4000-8000-000000000004',
      conversation_id: 'c0000000-0000-4000-8000-000000000003',
      sender_id: 'a0000000-0000-4000-8000-000000000001',
      body: 'hi',
      created_at: createdAt,
      peer_read_at: null,
    });
    const actual = await service.sendDirectMessage({
      senderId: 'a0000000-0000-4000-8000-000000000001',
      peerUserId: 'b0000000-0000-4000-8000-000000000002',
      body: ' hi ',
    });
    expect(actual.body).toBe('hi');
    expect(actual.media).toEqual([]);
    expect(actual.created_at).toBe(createdAt.toISOString());
    expect(chatRepo.insertDirectMessage).toHaveBeenCalledWith({
      conversationId: 'c0000000-0000-4000-8000-000000000003',
      senderId: 'a0000000-0000-4000-8000-000000000001',
      body: 'hi',
    });
  });

  it('listDirectMessagesForRest returns empty when no conversation', async () => {
    socialGraph.areFriends.mockResolvedValue(true);
    chatRepo.findConversationIdByUserPair.mockResolvedValue(null);
    const actual = await service.listDirectMessagesForRest({
      viewerUserId: 'a0000000-0000-4000-8000-000000000001',
      peerUserId: 'b0000000-0000-4000-8000-000000000002',
      limit: 20,
      offset: 0,
    });
    expect(actual).toEqual({ items: [], total: 0 });
    expect(chatRepo.countMessagesInConversation).not.toHaveBeenCalled();
  });

  it('blockUser throws Conflict on unique violation', async () => {
    socialGraph.userExists.mockResolvedValue(true);
    userBlocks.blockUser.mockRejectedValue({ code: '23505' });
    await expect(
      service.blockUser({
        blockerId: 'a0000000-0000-4000-8000-000000000001',
        blockedId: 'b0000000-0000-4000-8000-000000000002',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('deleteDirectMessageForViewer notifies websocket room', async () => {
    chatRepo.deleteDirectMessageIfParticipant.mockResolvedValue({
      deleted: true,
      conversationId: 'c0000000-0000-4000-8000-000000000003',
    });
    await service.deleteDirectMessageForViewer({
      viewerUserId: 'a0000000-0000-4000-8000-000000000001',
      messageId: 'd0000000-0000-4000-8000-000000000004',
    });
    expect(chatGateway.notifyDirectMessageDeleted).toHaveBeenCalledWith({
      conversation_id: 'c0000000-0000-4000-8000-000000000003',
      message_id: 'd0000000-0000-4000-8000-000000000004',
    });
  });
});
