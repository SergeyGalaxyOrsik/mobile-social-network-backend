import { Injectable } from '@nestjs/common';
import {
  UserBlocksRepository,
  type BlockListRow,
} from './user-blocks.repository';

@Injectable()
export class UserBlocksService {
  constructor(private readonly userBlocks: UserBlocksRepository) {}

  public async isEitherUserBlockingOther(params: {
    readonly userIdA: string;
    readonly userIdB: string;
  }): Promise<boolean> {
    return this.userBlocks.isEitherUserBlockingOther(params);
  }

  public async blockUser(params: {
    readonly blockerId: string;
    readonly blockedId: string;
  }): Promise<void> {
    await this.userBlocks.runInTransaction((client) =>
      this.userBlocks.insertBlockPair({
        blockerId: params.blockerId,
        blockedId: params.blockedId,
        client,
      }),
    );
  }

  public async unblockUser(params: {
    readonly blockerId: string;
    readonly blockedId: string;
  }): Promise<boolean> {
    return this.userBlocks.deleteBlockPair({
      blockerId: params.blockerId,
      blockedId: params.blockedId,
    });
  }

  public async listBlockedUsersForBlocker(
    blockerId: string,
  ): Promise<readonly BlockListRow[]> {
    return this.userBlocks.listBlocksByBlocker(blockerId);
  }
}
