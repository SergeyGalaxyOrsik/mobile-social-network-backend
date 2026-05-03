import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { PoolClient } from 'pg';
import { generateAvatarPng } from '../avatar/avatar.generator';
import { S3Service } from '../storage/s3.service';
import type { RegisterDto } from './dto/register.dto';
import { UserRegistrationRepository } from './user-registration.repository';

export type RegisterUserCoreResult = {
  readonly userId: string;
  readonly objectKey: string;
  readonly email: string;
  readonly username: string;
};

/**
 * Application use-case: transactional user row + profile + defaults + avatar object storage.
 * Caller owns BEGIN/COMMIT and follow-up audit/session writes on the same `PoolClient`.
 */
@Injectable()
export class RegisterUserUseCase {
  constructor(
    private readonly registration: UserRegistrationRepository,
    private readonly s3: S3Service,
  ) {}

  public async executeRegisterCore(
    client: PoolClient,
    dto: RegisterDto,
    passwordHash: string,
  ): Promise<RegisterUserCoreResult> {
    await this.registration.assertEmailAndUsernameFree(
      client,
      dto.email,
      dto.username,
    );
    const userId = await this.registration.insertUser(
      client,
      dto.email,
      passwordHash,
    );
    const png = await generateAvatarPng(dto.username);
    const objectKey = `avatars/${userId}/${randomUUID()}.png`;
    await this.s3.putObject(objectKey, png, 'image/png');
    const mediaId = await this.registration.insertAvatarMedia({
      client,
      userId,
      objectKey,
      sizeBytes: png.length,
    });
    await this.registration.insertProfile(
      client,
      userId,
      dto.username,
      mediaId,
    );
    await this.registration.insertDefaultUserSettings(client, userId);
    await this.registration.insertPrivacySettings(client, userId);
    await this.registration.insertDefaultUserRole(client, userId);
    return {
      userId,
      objectKey,
      email: dto.email,
      username: dto.username,
    };
  }
}
