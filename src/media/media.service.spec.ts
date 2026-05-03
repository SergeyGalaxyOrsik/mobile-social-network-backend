import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { S3Service } from '../storage/s3.service';
import { MediaRepository } from './media.repository';
import { MediaService } from './media.service';

describe('MediaService', () => {
  let service: MediaService;
  let repo: jest.Mocked<
    Pick<
      MediaRepository,
      | 'insertPendingMedia'
      | 'setMultipartUploadId'
      | 'findOwnedById'
      | 'markReady'
      | 'markAborted'
      | 'findReadyMediaIdsForUser'
    >
  >;
  let s3: jest.Mocked<
    Pick<
      S3Service,
      | 'getPresignedPutObjectUrl'
      | 'createMultipartUpload'
      | 'getPresignedUploadPartUrl'
      | 'completeMultipartUpload'
      | 'abortMultipartUpload'
      | 'headObject'
    >
  >;

  beforeEach(async () => {
    repo = {
      insertPendingMedia: jest.fn(),
      setMultipartUploadId: jest.fn(),
      findOwnedById: jest.fn(),
      markReady: jest.fn(),
      markAborted: jest.fn(),
      findReadyMediaIdsForUser: jest.fn(),
    };
    s3 = {
      getPresignedPutObjectUrl: jest.fn().mockResolvedValue('https://put'),
      createMultipartUpload: jest.fn().mockResolvedValue({ uploadId: 'up1' }),
      getPresignedUploadPartUrl: jest.fn().mockResolvedValue('https://part'),
      completeMultipartUpload: jest.fn().mockResolvedValue(undefined),
      abortMultipartUpload: jest.fn().mockResolvedValue(undefined),
      headObject: jest.fn().mockResolvedValue({
        contentLength: 100,
        contentType: 'image/jpeg',
      }),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MediaService,
        { provide: MediaRepository, useValue: repo },
        { provide: S3Service, useValue: s3 },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue(undefined),
          },
        },
      ],
    }).compile();
    service = module.get(MediaService);
  });

  it('initUpload returns single strategy for small files', async () => {
    const result = await service.initUpload('user-1', {
      contentType: 'image/jpeg',
      fileSizeBytes: 1024,
    });
    expect(result.strategy).toBe('single');
    expect(result.uploadUrl).toBe('https://put');
    expect(repo.insertPendingMedia).toHaveBeenCalled();
    expect(s3.getPresignedPutObjectUrl).toHaveBeenCalled();
    expect(s3.createMultipartUpload).not.toHaveBeenCalled();
  });

  it('initUpload returns multipart for large files', async () => {
    const result = await service.initUpload('user-1', {
      contentType: 'video/mp4',
      fileSizeBytes: 20 * 1024 * 1024,
    });
    expect(result.strategy).toBe('multipart');
    expect(result.uploadId).toBe('up1');
    expect(result.partCount).toBeGreaterThan(0);
    expect(repo.setMultipartUploadId).toHaveBeenCalled();
  });

  it('initUpload rejects unsupported mime', async () => {
    await expect(
      service.initUpload('user-1', {
        contentType: 'application/zip',
        fileSizeBytes: 100,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('completeUpload single uses headObject', async () => {
    repo.findOwnedById.mockResolvedValue({
      media_id: 'm1',
      user_id: 'u1',
      type: 'image/jpeg',
      path: 'media/u1/m.jpg',
      size: '100',
      upload_status: 'pending',
      s3_upload_id: null,
    });
    repo.markReady.mockResolvedValue(true);
    await service.completeUpload('u1', 'm1', {});
    expect(s3.headObject).toHaveBeenCalledWith('media/u1/m.jpg');
    expect(s3.completeMultipartUpload).not.toHaveBeenCalled();
    expect(repo.markReady).toHaveBeenCalled();
  });

  it('getPartPresignUrl throws when not multipart', async () => {
    repo.findOwnedById.mockResolvedValue({
      media_id: 'm1',
      user_id: 'u1',
      type: 'image/jpeg',
      path: 'k',
      size: '100',
      upload_status: 'pending',
      s3_upload_id: null,
    });
    await expect(
      service.getPartPresignUrl('u1', 'm1', 1),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('getPartPresignUrl returns url for multipart', async () => {
    repo.findOwnedById.mockResolvedValue({
      media_id: 'm1',
      user_id: 'u1',
      type: 'video/mp4',
      path: 'media/u1/m.mp4',
      size: String(10 * 1024 * 1024),
      upload_status: 'pending',
      s3_upload_id: 'uid',
    });
    const out = await service.getPartPresignUrl('u1', 'm1', 1);
    expect(out.uploadUrl).toBe('https://part');
  });

  it('abortUpload calls S3 abort when multipart', async () => {
    repo.findOwnedById.mockResolvedValue({
      media_id: 'm1',
      user_id: 'u1',
      type: 'video/mp4',
      path: 'k',
      size: '100',
      upload_status: 'pending',
      s3_upload_id: 'uid',
    });
    repo.markAborted.mockResolvedValue(true);
    await service.abortUpload('u1', 'm1');
    expect(s3.abortMultipartUpload).toHaveBeenCalledWith('k', 'uid');
  });

  it('getPartPresignUrl throws NotFound when missing', async () => {
    repo.findOwnedById.mockResolvedValue(null);
    await expect(
      service.getPartPresignUrl('u1', 'm1', 1),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
