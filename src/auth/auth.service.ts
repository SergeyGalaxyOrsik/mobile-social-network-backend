import {
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import type { SignOptions } from 'jsonwebtoken';
import { Pool, PoolClient } from 'pg';
import { AuthAuditService } from '../audit/services/auth-audit.service';
import type { AuthRequestMeta } from '../common/http/auth-request-meta.type';
import { S3Service } from '../storage/s3.service';
import type { RegisterDto } from './dto/register.dto';
import type { LoginDto } from './dto/login.dto';
import type { RefreshTokenBodyDto } from './dto/refresh-token-body.dto';
import type { JwtPayload } from './jwt-payload.interface';
import { RegisterUserUseCase } from './register-user.use-case';

export type AuthUserView = {
  userId: string;
  email: string;
  username: string;
  avatarUrl: string | null;
};

export type AuthSessionBundle = {
  accessToken: string;
  refreshToken: string;
  user: AuthUserView;
};

@Injectable()
export class AuthService {
  constructor(
    @Inject('PG_POOL') private readonly pool: Pool,
    private readonly jwtService: JwtService,
    private readonly s3: S3Service,
    private readonly config: ConfigService,
    private readonly authAudit: AuthAuditService,
    private readonly registerUser: RegisterUserUseCase,
  ) {}

  async register(
    dto: RegisterDto,
    meta: AuthRequestMeta,
  ): Promise<AuthSessionBundle> {
    const passwordHash = await bcrypt.hash(dto.password, 10);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const core = await this.registerUser.executeRegisterCore(
        client,
        dto,
        passwordHash,
      );
      const { userId, objectKey, email, username } = core;
      const refreshExpiresAt = this.executeBuildRefreshExpiresAt();
      const { refreshToken } =
        await this.authAudit.executeRegisterAuditAndSessionInTransaction({
          client,
          userId,
          email,
          meta,
          refreshExpiresAt,
        });
      await client.query('COMMIT');
      const avatarUrl = this.s3.publicUrlForKey(objectKey);
      const accessToken = await this.signToken(userId, email);
      return {
        accessToken,
        refreshToken,
        user: {
          userId,
          email,
          username,
          avatarUrl,
        },
      };
    } catch (err) {
      await this.safeRollback(client);
      if (err instanceof ConflictException) {
        throw err;
      }
      if (this.isUniqueViolation(err)) {
        throw new ConflictException('Email or username already in use');
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async login(
    dto: LoginDto,
    meta: AuthRequestMeta,
  ): Promise<AuthSessionBundle> {
    const result = await this.pool.query<{
      user_id: string;
      email: string;
      password_hash: string;
      username: string | null;
      avatar_path: string | null;
    }>(
      `
      SELECT u.user_id, u.email, u.password_hash, p.username, mf.path AS avatar_path
      FROM users u
      LEFT JOIN profiles p ON p.user_id = u.user_id
      LEFT JOIN media_files mf ON mf.media_id = p.avatar_id
      WHERE u.email = $1
      `,
      [dto.email],
    );
    const row = result.rows[0];
    if (!row) {
      await this.authAudit.executeRecordFailedLoginUnknownEmail({
        email: dto.email,
        meta,
      });
      throw new UnauthorizedException('Invalid credentials');
    }
    const ok = await bcrypt.compare(dto.password, row.password_hash);
    if (!ok) {
      await this.authAudit.executeRecordFailedLoginBadPassword({
        userId: row.user_id,
        email: row.email,
        meta,
      });
      throw new UnauthorizedException('Invalid credentials');
    }
    const avatarUrl = row.avatar_path
      ? this.s3.publicUrlForKey(row.avatar_path)
      : null;
    const { refreshToken } =
      await this.authAudit.executeRecordSuccessfulLoginWithNewSession({
        userId: row.user_id,
        email: row.email,
        meta,
        refreshExpiresAt: this.executeBuildRefreshExpiresAt(),
      });
    const accessToken = await this.signToken(row.user_id, row.email);
    return {
      accessToken,
      refreshToken,
      user: {
        userId: row.user_id,
        email: row.email,
        username: row.username ?? dto.email.split('@')[0],
        avatarUrl,
      },
    };
  }

  async refresh(dto: RefreshTokenBodyDto): Promise<AuthSessionBundle> {
    const rotated = await this.authAudit.executeRecordSuccessfulRefresh({
      currentRefreshTokenPlain: dto.refreshToken,
      nextExpiresAt: this.executeBuildRefreshExpiresAt(),
    });
    if (!rotated) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    const accessToken = await this.signToken(rotated.userId, rotated.email);
    const user = await this.executeLoadAuthUserView(rotated.userId);
    if (!user) {
      throw new UnauthorizedException();
    }
    return {
      accessToken,
      refreshToken: rotated.refreshToken,
      user,
    };
  }

  async logout(dto: RefreshTokenBodyDto): Promise<void> {
    await this.authAudit.executeRecordLogout({
      refreshTokenPlain: dto.refreshToken,
    });
  }

  async getProfile(userId: string): Promise<AuthUserView> {
    const view = await this.executeLoadAuthUserView(userId);
    if (!view) {
      throw new UnauthorizedException();
    }
    return view;
  }

  private executeBuildRefreshExpiresAt(): Date {
    const daysRaw = this.config.get<string | number>(
      'JWT_REFRESH_EXPIRES_DAYS',
      30,
    );
    const days =
      typeof daysRaw === 'string' ? Number.parseInt(daysRaw, 10) : daysRaw;
    const safeDays = Number.isFinite(days) && days > 0 ? days : 30;
    return new Date(Date.now() + safeDays * 86_400_000);
  }

  private async executeLoadAuthUserView(
    userId: string,
  ): Promise<AuthUserView | null> {
    const result = await this.pool.query<{
      user_id: string;
      email: string;
      username: string | null;
      avatar_path: string | null;
    }>(
      `
      SELECT u.user_id, u.email, p.username, mf.path AS avatar_path
      FROM users u
      JOIN profiles p ON p.user_id = u.user_id
      LEFT JOIN media_files mf ON mf.media_id = p.avatar_id
      WHERE u.user_id = $1
      `,
      [userId],
    );
    const profileRow = result.rows[0];
    if (!profileRow) {
      return null;
    }
    return {
      userId: profileRow.user_id,
      email: profileRow.email,
      username: profileRow.username ?? profileRow.email.split('@')[0],
      avatarUrl: profileRow.avatar_path
        ? this.s3.publicUrlForKey(profileRow.avatar_path)
        : null,
    };
  }

  private getAccessExpiresIn(): SignOptions['expiresIn'] {
    const fromAccess = this.config.get<string>('JWT_ACCESS_EXPIRES_IN');
    const fromLegacy = this.config.get<string>('JWT_EXPIRES_IN', '7d');
    return (fromAccess ?? fromLegacy ?? '7d') as SignOptions['expiresIn'];
  }

  private async signToken(userId: string, email: string): Promise<string> {
    const payload: JwtPayload = { sub: userId, email };
    return this.jwtService.signAsync(payload, {
      expiresIn: this.getAccessExpiresIn(),
    });
  }

  private async safeRollback(client: PoolClient): Promise<void> {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore
    }
  }

  private isUniqueViolation(err: unknown): boolean {
    return (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code: string }).code === '23505'
    );
  }
}
