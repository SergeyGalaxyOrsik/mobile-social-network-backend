import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { NotificationComposerService } from '../notifications/notification-composer.service';
import { PostsService } from '../posts/posts.service';
import { S3Service } from '../storage/s3.service';
import type { CreateUserReportDto } from './dto/create-user-report.dto';
import { ReportsService } from '../moderation/reports.service';
import { SocialGraphRepository } from './social-graph.repository';
import { SocialService } from './social.service';
import { UserBlocksService } from './user-blocks.service';

describe('SocialService', () => {
  let service: SocialService;
  let reports: { createUserReport: jest.Mock };
  let socialGraph: {
    userExists: jest.Mock;
    areFriends: jest.Mock;
    sendFriendRequest: jest.Mock;
    acceptFriendRequest: jest.Mock;
    declineFriendRequest: jest.Mock;
    cancelOutgoingFriendRequest: jest.Mock;
    findProfileWithRelation: jest.Mock;
    searchUsers: jest.Mock;
    findFriendsPaginated: jest.Mock;
    listIncomingFriendRequests: jest.Mock;
    listOutgoingFriendRequests: jest.Mock;
    getUsername: jest.Mock;
  };
  let postsService: { getProfilePosts: jest.Mock };
  let s3: { publicUrlForKey: jest.Mock };
  let notificationComposer: {
    scheduleFriendRequestCreated: jest.Mock;
    scheduleFriendAdded: jest.Mock;
  };
  let userBlocks: { isEitherUserBlockingOther: jest.Mock };

  beforeEach(async () => {
    socialGraph = {
      userExists: jest.fn(),
      areFriends: jest.fn(),
      sendFriendRequest: jest.fn(),
      acceptFriendRequest: jest.fn(),
      declineFriendRequest: jest.fn(),
      cancelOutgoingFriendRequest: jest.fn(),
      findProfileWithRelation: jest.fn(),
      searchUsers: jest.fn(),
      findFriendsPaginated: jest.fn(),
      listIncomingFriendRequests: jest.fn(),
      listOutgoingFriendRequests: jest.fn(),
      getUsername: jest.fn().mockResolvedValue('alice'),
    };
    postsService = { getProfilePosts: jest.fn() };
    s3 = { publicUrlForKey: jest.fn((k: string) => `https://cdn/${k}`) };
    notificationComposer = {
      scheduleFriendRequestCreated: jest.fn(),
      scheduleFriendAdded: jest.fn(),
    };
    userBlocks = {
      isEitherUserBlockingOther: jest.fn().mockResolvedValue(false),
    };
    reports = { createUserReport: jest.fn() };
    socialGraph.findFriendsPaginated.mockResolvedValue({ rows: [], total: 0 });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SocialService,
        { provide: SocialGraphRepository, useValue: socialGraph },
        { provide: UserBlocksService, useValue: userBlocks },
        { provide: PostsService, useValue: postsService },
        { provide: S3Service, useValue: s3 },
        { provide: NotificationComposerService, useValue: notificationComposer },
        { provide: ReportsService, useValue: reports },
      ],
    }).compile();
    service = module.get(SocialService);
  });

  it('sendFriendRequest rejects self-target', async () => {
    await expect(
      service.sendFriendRequest({ requesterId: 'a', targetUserId: 'a' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('sendFriendRequest returns 404 when target missing', async () => {
    socialGraph.userExists.mockResolvedValue(false);
    await expect(
      service.sendFriendRequest({ requesterId: 'a', targetUserId: 'b' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('sendFriendRequest returns 403 when users block each other', async () => {
    socialGraph.userExists.mockResolvedValue(true);
    socialGraph.areFriends.mockResolvedValue(false);
    userBlocks.isEitherUserBlockingOther.mockResolvedValue(true);
    await expect(
      service.sendFriendRequest({ requesterId: 'a', targetUserId: 'b' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('sendFriendRequest returns 409 when already friends', async () => {
    socialGraph.userExists.mockResolvedValue(true);
    socialGraph.areFriends.mockResolvedValue(true);
    await expect(
      service.sendFriendRequest({ requesterId: 'a', targetUserId: 'b' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('sendFriendRequest returns pending outcome', async () => {
    socialGraph.userExists.mockResolvedValue(true);
    socialGraph.areFriends.mockResolvedValue(false);
    socialGraph.sendFriendRequest.mockResolvedValue({
      kind: 'created',
      request_id: 'req-1',
    });
    const result = await service.sendFriendRequest({
      requesterId: 'a',
      targetUserId: 'b',
    });
    expect(result).toEqual({ outcome: 'pending', request_id: 'req-1' });
    expect(notificationComposer.scheduleFriendRequestCreated).toHaveBeenCalledWith({
      recipientUserId: 'b',
      requestId: 'req-1',
      fromUserId: 'a',
      fromUsername: 'alice',
    });
  });

  it('sendFriendRequest returns friends on auto-accept', async () => {
    socialGraph.userExists.mockResolvedValue(true);
    socialGraph.areFriends.mockResolvedValue(false);
    socialGraph.sendFriendRequest.mockResolvedValue({ kind: 'auto_accepted' });
    const result = await service.sendFriendRequest({
      requesterId: 'a',
      targetUserId: 'b',
    });
    expect(result).toEqual({ outcome: 'friends', request_id: null });
    expect(notificationComposer.scheduleFriendAdded).toHaveBeenCalledTimes(2);
  });

  it('sendFriendRequest returns 409 on already_pending from repository', async () => {
    socialGraph.userExists.mockResolvedValue(true);
    socialGraph.areFriends.mockResolvedValue(false);
    socialGraph.sendFriendRequest.mockResolvedValue({
      kind: 'already_pending',
      request_id: 'x',
    });
    await expect(
      service.sendFriendRequest({ requesterId: 'a', targetUserId: 'b' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('acceptFriendRequest throws when repository returns not_found', async () => {
    socialGraph.acceptFriendRequest.mockResolvedValue({ status: 'not_found' });
    await expect(
      service.acceptFriendRequest({ recipientId: 'b', requestId: 'r1' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('acceptFriendRequest notifies requester when accepted', async () => {
    socialGraph.acceptFriendRequest.mockResolvedValue({
      status: 'accepted',
      requesterId: 'requester',
      recipientId: 'recipient',
    });
    socialGraph.getUsername.mockResolvedValue('bob');
    await service.acceptFriendRequest({ recipientId: 'recipient', requestId: 'r1' });
    expect(notificationComposer.scheduleFriendAdded).toHaveBeenCalledWith({
      recipientUserId: 'requester',
      peerUserId: 'recipient',
      peerUsername: 'bob',
    });
  });

  it('declineFriendRequest throws when repository returns not_found', async () => {
    socialGraph.declineFriendRequest.mockResolvedValue('not_found');
    await expect(
      service.declineFriendRequest({ recipientId: 'b', requestId: 'r1' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('createUserReport rejects self-report', async () => {
    reports.createUserReport.mockRejectedValue(
      new BadRequestException('Cannot report yourself'),
    );
    const dto: CreateUserReportDto = { reason_code: 'spam' };
    await expect(
      service.createUserReport({
        reporterId: 'u',
        reportedUserId: 'u',
        dto,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('createUserReport returns report id', async () => {
    reports.createUserReport.mockResolvedValue({ report_id: 'rep-1' });
    const dto: CreateUserReportDto = { reason_code: 'spam', details: 'x' };
    const result = await service.createUserReport({
      reporterId: 'a',
      reportedUserId: 'b',
      dto,
    });
    expect(result).toEqual({ report_id: 'rep-1' });
  });
});
