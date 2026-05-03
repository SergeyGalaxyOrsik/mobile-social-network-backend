import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { AuthAuditService } from '../audit/services/auth-audit.service';
import { generateAvatarPng } from '../avatar/avatar.generator';
import { S3Service } from '../storage/s3.service';
import type { AuthRequestMeta } from '../common/http/auth-request-meta.type';
import { AuthService } from './auth.service';
import { RegisterUserUseCase } from './register-user.use-case';
import { UserRegistrationRepository } from './user-registration.repository';

jest.mock('../avatar/avatar.generator', () => ({
  generateAvatarPng: jest.fn().mockResolvedValue(Buffer.from('fake-png')),
}));

jest.mock('bcrypt', () => ({
  hash: jest.fn().mockResolvedValue('$2b$hashed'),
  compare: jest.fn().mockResolvedValue(true),
}));

describe('AuthService', () => {
  let service: AuthService;
  let pool: { connect: jest.Mock; query: jest.Mock };
  let jwtService: { signAsync: jest.Mock };
  let s3: {
    putObject: jest.Mock;
    publicUrlForKey: jest.Mock;
  };
  let mockClient: {
    query: jest.Mock;
    release: jest.Mock;
  };
  let authAudit: {
    executeRegisterAuditAndSessionInTransaction: jest.Mock;
    executeRecordFailedLoginUnknownEmail: jest.Mock;
    executeRecordFailedLoginBadPassword: jest.Mock;
    executeRecordSuccessfulLoginWithNewSession: jest.Mock;
    executeRecordSuccessfulRefresh: jest.Mock;
    executeRecordLogout: jest.Mock;
  };
  const meta: AuthRequestMeta = { clientIp: '127.0.0.1', userAgent: 'jest' };

  beforeEach(async () => {
    mockClient = {
      query: jest.fn(),
      release: jest.fn(),
    };
    pool = {
      connect: jest.fn().mockResolvedValue(mockClient),
      query: jest.fn(),
    };
    jwtService = {
      signAsync: jest.fn().mockResolvedValue('jwt-token'),
    };
    s3 = {
      putObject: jest.fn().mockResolvedValue(undefined),
      publicUrlForKey: jest.fn((key: string) => `http://minio/bucket/${key}`),
    };
    authAudit = {
      executeRegisterAuditAndSessionInTransaction: jest
        .fn()
        .mockResolvedValue({ refreshToken: 'refresh-token' }),
      executeRecordFailedLoginUnknownEmail: jest.fn().mockResolvedValue(undefined),
      executeRecordFailedLoginBadPassword: jest.fn().mockResolvedValue(undefined),
      executeRecordSuccessfulLoginWithNewSession: jest
        .fn()
        .mockResolvedValue({ refreshToken: 'refresh-token' }),
      executeRecordSuccessfulRefresh: jest.fn(),
      executeRecordLogout: jest.fn().mockResolvedValue(undefined),
    };
    const config = {
      get: jest.fn((key: string, def?: unknown) => {
        if (key === 'JWT_REFRESH_EXPIRES_DAYS') {
          return 30;
        }
        if (key === 'JWT_ACCESS_EXPIRES_IN') {
          return undefined;
        }
        if (key === 'JWT_EXPIRES_IN') {
          return '7d';
        }
        return def;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: 'PG_POOL', useValue: pool },
        { provide: JwtService, useValue: jwtService },
        { provide: S3Service, useValue: s3 },
        { provide: ConfigService, useValue: config },
        { provide: AuthAuditService, useValue: authAudit },
        RegisterUserUseCase,
        UserRegistrationRepository,
      ],
    }).compile();

    service = module.get(AuthService);
    jest.mocked(bcrypt.hash).mockResolvedValue('$2b$hashed' as never);
    jest.mocked(bcrypt.compare).mockResolvedValue(true as never);
  });

  afterEach(() => {
    jest.mocked(generateAvatarPng).mockClear();
    jest.mocked(bcrypt.compare).mockResolvedValue(true as never);
  });

  describe('register', () => {
    it('creates user, uploads avatar, returns token and user', async () => {
      mockClient.query
        .mockResolvedValueOnce({} as never)
        .mockResolvedValueOnce({ rowCount: 0 })
        .mockResolvedValueOnce({ rowCount: 0 })
        .mockResolvedValueOnce({
          rows: [{ user_id: 'user-uuid' }],
          rowCount: 1,
        })
        .mockResolvedValueOnce({
          rows: [{ media_id: 'media-uuid' }],
          rowCount: 1,
        })
        .mockResolvedValueOnce({ rowCount: 1 })
        .mockResolvedValueOnce({ rowCount: 1 })
        .mockResolvedValueOnce({ rowCount: 1 })
        .mockResolvedValueOnce({ rowCount: 1 })
        .mockResolvedValueOnce({} as never);

      const result = await service.register(
        {
          email: 'a@b.com',
          password: 'password12',
          username: 'nick',
        },
        meta,
      );

      expect(result.accessToken).toBe('jwt-token');
      expect(result.refreshToken).toBe('refresh-token');
      expect(result.user.userId).toBe('user-uuid');
      expect(result.user.email).toBe('a@b.com');
      expect(result.user.username).toBe('nick');
      expect(result.user.avatarUrl).toMatch(
        /^http:\/\/minio\/bucket\/avatars\/user-uuid\/[0-9a-f-]{36}\.png$/,
      );
      expect(s3.putObject).toHaveBeenCalledWith(
        expect.stringMatching(/^avatars\/user-uuid\/[0-9a-f-]{36}\.png$/),
        expect.any(Buffer),
        'image/png',
      );
      expect(jwtService.signAsync).toHaveBeenCalledWith(
        { sub: 'user-uuid', email: 'a@b.com' },
        { expiresIn: '7d' },
      );
      expect(authAudit.executeRegisterAuditAndSessionInTransaction).toHaveBeenCalled();
      expect(mockClient.release).toHaveBeenCalled();
    });

    it('throws ConflictException when email exists', async () => {
      mockClient.query
        .mockResolvedValueOnce({} as never)
        .mockResolvedValueOnce({ rowCount: 1 });

      await expect(
        service.register(
          {
            email: 'taken@b.com',
            password: 'password12',
            username: 'u',
          },
          meta,
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
    });

    it('throws ConflictException when username exists', async () => {
      mockClient.query
        .mockResolvedValueOnce({} as never)
        .mockResolvedValueOnce({ rowCount: 0 })
        .mockResolvedValueOnce({ rowCount: 1 });

      await expect(
        service.register(
          {
            email: 'new@b.com',
            password: 'password12',
            username: 'taken',
          },
          meta,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('maps unique violation to ConflictException', async () => {
      mockClient.query
        .mockResolvedValueOnce({} as never)
        .mockResolvedValueOnce({ rowCount: 0 })
        .mockResolvedValueOnce({ rowCount: 0 })
        .mockRejectedValueOnce({ code: '23505' });

      await expect(
        service.register(
          {
            email: 'a@b.com',
            password: 'password12',
            username: 'nick',
          },
          meta,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('login', () => {
    it('returns token when credentials match', async () => {
      pool.query.mockResolvedValue({
        rows: [
          {
            user_id: 'u1',
            email: 'a@b.com',
            password_hash: 'hash',
            username: 'nick',
            avatar_path: 'avatars/u1/a.png',
          },
        ],
        rowCount: 1,
      });

      const result = await service.login(
        {
          email: 'a@b.com',
          password: 'password12',
        },
        meta,
      );

      expect(result.accessToken).toBe('jwt-token');
      expect(result.refreshToken).toBe('refresh-token');
      expect(result.user.userId).toBe('u1');
      expect(result.user.avatarUrl).toBe(
        'http://minio/bucket/avatars/u1/a.png',
      );
      expect(authAudit.executeRecordSuccessfulLoginWithNewSession).toHaveBeenCalled();
    });

    it('throws when user not found', async () => {
      pool.query.mockResolvedValue({ rows: [], rowCount: 0 });

      await expect(
        service.login({ email: 'x@y.com', password: 'password12' }, meta),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(authAudit.executeRecordFailedLoginUnknownEmail).toHaveBeenCalled();
    });

    it('throws when password does not match', async () => {
      pool.query.mockResolvedValue({
        rows: [
          {
            user_id: 'u1',
            email: 'a@b.com',
            password_hash: 'hash',
            username: 'n',
            avatar_path: null,
          },
        ],
        rowCount: 1,
      });
      jest.mocked(bcrypt.compare).mockResolvedValueOnce(false as never);

      await expect(
        service.login({ email: 'a@b.com', password: 'wrong' }, meta),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(authAudit.executeRecordFailedLoginBadPassword).toHaveBeenCalled();
    });
  });

  describe('refresh', () => {
    it('returns new bundle when rotation succeeds', async () => {
      authAudit.executeRecordSuccessfulRefresh.mockResolvedValue({
        refreshToken: 'new-refresh',
        userId: 'u1',
        email: 'a@b.com',
        sessionId: 'sid',
      });
      pool.query.mockResolvedValue({
        rows: [
          {
            user_id: 'u1',
            email: 'a@b.com',
            username: 'nick',
            avatar_path: null,
          },
        ],
        rowCount: 1,
      });

      const result = await service.refresh({
        refreshToken: 'x'.repeat(32),
      });

      expect(result.refreshToken).toBe('new-refresh');
      expect(result.user.userId).toBe('u1');
    });

    it('throws when rotation fails', async () => {
      authAudit.executeRecordSuccessfulRefresh.mockResolvedValue(null);

      await expect(
        service.refresh({ refreshToken: 'y'.repeat(32) }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('logout', () => {
    it('delegates to audit', async () => {
      await service.logout({ refreshToken: 'z'.repeat(32) });
      expect(authAudit.executeRecordLogout).toHaveBeenCalledWith({
        refreshTokenPlain: 'z'.repeat(32),
      });
    });
  });

  describe('getProfile', () => {
    it('returns profile', async () => {
      pool.query.mockResolvedValue({
        rows: [
          {
            user_id: 'u1',
            email: 'a@b.com',
            username: 'nick',
            avatar_path: null,
          },
        ],
        rowCount: 1,
      });

      const p = await service.getProfile('u1');
      expect(p.userId).toBe('u1');
      expect(p.username).toBe('nick');
      expect(p.avatarUrl).toBeNull();
    });

    it('throws when profile missing', async () => {
      pool.query.mockResolvedValue({ rows: [], rowCount: 0 });

      await expect(service.getProfile('missing')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });
});
