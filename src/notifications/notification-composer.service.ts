import { Injectable, Logger } from '@nestjs/common';
import { NOTIFICATION_TYPE } from './domain/notification-type.constants';
import { NotificationDispatchService } from './notification-dispatch.service';
import { NotificationsRepository } from './notifications.repository';

/**
 * Creates persisted in-app notifications and schedules push delivery via the outbox.
 */
@Injectable()
export class NotificationComposerService {
  private readonly logger = new Logger(NotificationComposerService.name);

  constructor(
    private readonly notificationsRepo: NotificationsRepository,
    private readonly dispatch: NotificationDispatchService,
  ) {}

  public scheduleFriendRequestCreated(params: {
    readonly recipientUserId: string;
    readonly requestId: string;
    readonly fromUserId: string;
    readonly fromUsername: string;
  }): void {
    void this.persistFriendRequestCreated(params).catch((err: unknown) => {
      this.logger.error('persistFriendRequestCreated failed', err);
    });
  }

  public scheduleFriendAdded(params: {
    readonly recipientUserId: string;
    readonly peerUserId: string;
    readonly peerUsername: string;
  }): void {
    void this.persistFriendAdded(params).catch((err: unknown) => {
      this.logger.error('persistFriendAdded failed', err);
    });
  }

  public scheduleFriendNewPost(params: {
    readonly recipientUserIds: readonly string[];
    readonly postId: string;
    readonly postCode: string;
    readonly authorUserId: string;
    readonly authorUsername: string;
  }): void {
    void this.persistFriendNewPost(params).catch((err: unknown) => {
      this.logger.error('persistFriendNewPost failed', err);
    });
  }

  private async persistFriendRequestCreated(params: {
    readonly recipientUserId: string;
    readonly requestId: string;
    readonly fromUserId: string;
    readonly fromUsername: string;
  }): Promise<void> {
    const id = await this.notificationsRepo.insertWithOutbox({
      recipientUserId: params.recipientUserId,
      typeCode: NOTIFICATION_TYPE.FRIEND_REQUEST,
      actorUserId: params.fromUserId,
      title: 'Friend request',
      body: `${params.fromUsername} sent you a friend request`,
      payload: {
        request_id: params.requestId,
        from_user_id: params.fromUserId,
        from_username: params.fromUsername,
      },
    });
    this.dispatch.scheduleProcess(id);
  }

  private async persistFriendAdded(params: {
    readonly recipientUserId: string;
    readonly peerUserId: string;
    readonly peerUsername: string;
  }): Promise<void> {
    const id = await this.notificationsRepo.insertWithOutbox({
      recipientUserId: params.recipientUserId,
      typeCode: NOTIFICATION_TYPE.FRIEND_ADDED,
      actorUserId: params.peerUserId,
      title: 'New friend',
      body: `You are now friends with ${params.peerUsername}`,
      payload: {
        peer_user_id: params.peerUserId,
        peer_username: params.peerUsername,
      },
    });
    this.dispatch.scheduleProcess(id);
  }

  private async persistFriendNewPost(params: {
    readonly recipientUserIds: readonly string[];
    readonly postId: string;
    readonly postCode: string;
    readonly authorUserId: string;
    readonly authorUsername: string;
  }): Promise<void> {
    if (params.recipientUserIds.length === 0) {
      return;
    }
    const inputs = params.recipientUserIds.map((recipientUserId) => ({
      recipientUserId,
      typeCode: NOTIFICATION_TYPE.FRIEND_NEW_POST,
      actorUserId: params.authorUserId,
      title: 'New post',
      body: `${params.authorUsername} published a post`,
      payload: {
        post_id: params.postId,
        post_code: params.postCode,
        author_user_id: params.authorUserId,
        author_username: params.authorUsername,
      },
    }));
    const ids = await this.notificationsRepo.insertManyWithOutbox(inputs);
    for (const id of ids) {
      this.dispatch.scheduleProcess(id);
    }
  }
}
