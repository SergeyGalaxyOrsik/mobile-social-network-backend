import { Test, TestingModule } from '@nestjs/testing';
import { NotificationComposerService } from './notification-composer.service';
import { NotificationDispatchService } from './notification-dispatch.service';
import { NotificationsRepository } from './notifications.repository';

describe('NotificationComposerService', () => {
  let service: NotificationComposerService;
  let notificationsRepo: {
    insertWithOutbox: jest.Mock;
    insertManyWithOutbox: jest.Mock;
  };
  let dispatch: { scheduleProcess: jest.Mock };

  beforeEach(async () => {
    notificationsRepo = {
      insertWithOutbox: jest.fn().mockResolvedValue('n1'),
      insertManyWithOutbox: jest.fn().mockResolvedValue(['a', 'b']),
    };
    dispatch = { scheduleProcess: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationComposerService,
        { provide: NotificationsRepository, useValue: notificationsRepo },
        { provide: NotificationDispatchService, useValue: dispatch },
      ],
    }).compile();
    service = module.get(NotificationComposerService);
  });

  it('scheduleFriendRequestCreated persists then schedules dispatch', async () => {
    service.scheduleFriendRequestCreated({
      recipientUserId: 'u1',
      requestId: 'req',
      fromUserId: 'u2',
      fromUsername: 'Ann',
    });
    await new Promise((r) => setImmediate(r));
    expect(notificationsRepo.insertWithOutbox).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserId: 'u1',
        typeCode: 'friend_request',
        actorUserId: 'u2',
        title: 'Friend request',
      }),
    );
    expect(dispatch.scheduleProcess).toHaveBeenCalledWith('n1');
  });

  it('scheduleFriendNewPost skips persistence when no recipients', async () => {
    service.scheduleFriendNewPost({
      recipientUserIds: [],
      postId: 'p1',
      postCode: 'c',
      authorUserId: 'a',
      authorUsername: 'Author',
    });
    await new Promise((r) => setImmediate(r));
    expect(notificationsRepo.insertManyWithOutbox).not.toHaveBeenCalled();
    expect(dispatch.scheduleProcess).not.toHaveBeenCalled();
  });
});
