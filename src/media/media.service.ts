import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { S3Service } from '../storage/s3.service';
import type { CompleteUploadDto } from './dto/complete-upload.dto';
import type { InitUploadDto } from './dto/init-upload.dto';
import type { InitUploadResponseDto } from './dto/init-upload-response.dto';
import { MediaRepository } from './media.repository';

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

const MIN_PART_SIZE_BYTES = 5 * 1024 * 1024;

@Injectable()
export class MediaService {
  private readonly maxFileBytes: number;
  private readonly singlePutMaxBytes: number;
  private readonly partSizeBytes: number;
  private readonly presignExpiresSeconds: number;

  constructor(
    private readonly config: ConfigService,
    private readonly media: MediaRepository,
    private readonly s3: S3Service,
  ) {
    this.maxFileBytes = this.readNumberConfig(
      'MEDIA_MAX_FILE_BYTES',
      104857600,
    );
    this.singlePutMaxBytes = this.readNumberConfig(
      'MEDIA_SINGLE_PUT_MAX_BYTES',
      8388608,
    );
    this.partSizeBytes = this.readNumberConfig(
      'MEDIA_PART_SIZE_BYTES',
      5242880,
    );
    this.presignExpiresSeconds = this.readNumberConfig(
      'MEDIA_PRESIGN_EXPIRES_SECONDS',
      3600,
    );
    if (this.partSizeBytes < MIN_PART_SIZE_BYTES) {
      throw new Error(
        `MEDIA_PART_SIZE_BYTES must be at least ${MIN_PART_SIZE_BYTES}`,
      );
    }
  }

  private readNumberConfig(key: string, defaultValue: number): number {
    const raw = this.config.get<string | undefined>(key);
    if (raw === undefined || raw === '') {
      return defaultValue;
    }
    const n = Number.parseInt(raw, 10);
    if (Number.isNaN(n)) {
      return defaultValue;
    }
    return n;
  }

  private assertAllowedMime(mime: string): string {
    const ext = MIME_TO_EXT[mime];
    if (!ext) {
      throw new BadRequestException('Unsupported content type');
    }
    return ext;
  }

  async initUpload(
    userId: string,
    dto: InitUploadDto,
  ): Promise<InitUploadResponseDto> {
    const ext = this.assertAllowedMime(dto.contentType);
    if (dto.fileSizeBytes > this.maxFileBytes) {
      throw new BadRequestException('File size exceeds maximum');
    }
    const mediaId = randomUUID();
    const objectKey = `media/${userId}/${mediaId}.${ext}`;
    await this.media.insertPendingMedia({
      mediaId,
      userId,
      mimeType: dto.contentType,
      objectKey,
      declaredSize: dto.fileSizeBytes,
    });
    if (dto.fileSizeBytes <= this.singlePutMaxBytes) {
      const uploadUrl = await this.s3.getPresignedPutObjectUrl(
        objectKey,
        dto.contentType,
        this.presignExpiresSeconds,
      );
      return {
        strategy: 'single',
        mediaId,
        objectKey,
        uploadUrl,
        expiresInSeconds: this.presignExpiresSeconds,
      };
    }
    const { uploadId } = await this.s3.createMultipartUpload(
      objectKey,
      dto.contentType,
    );
    await this.media.setMultipartUploadId({
      mediaId,
      userId,
      uploadId,
    });
    const partCount = Math.ceil(dto.fileSizeBytes / this.partSizeBytes);
    return {
      strategy: 'multipart',
      mediaId,
      objectKey,
      uploadId,
      partSizeBytes: this.partSizeBytes,
      partCount,
      expiresInSeconds: this.presignExpiresSeconds,
    };
  }

  async getPartPresignUrl(
    userId: string,
    mediaId: string,
    partNumber: number,
  ): Promise<{ uploadUrl: string; expiresInSeconds: number }> {
    const row = await this.media.findOwnedById(mediaId, userId);
    if (!row || row.upload_status !== 'pending') {
      throw new NotFoundException('Media not found');
    }
    if (!row.s3_upload_id) {
      throw new BadRequestException('This upload does not use multipart');
    }
    const declaredSize = Number.parseInt(row.size, 10);
    const partCount = Math.ceil(declaredSize / this.partSizeBytes);
    if (partNumber < 1 || partNumber > partCount) {
      throw new BadRequestException('Invalid part number');
    }
    const uploadUrl = await this.s3.getPresignedUploadPartUrl(
      row.path,
      row.s3_upload_id,
      partNumber,
      this.presignExpiresSeconds,
    );
    return {
      uploadUrl,
      expiresInSeconds: this.presignExpiresSeconds,
    };
  }

  async completeUpload(
    userId: string,
    mediaId: string,
    dto: CompleteUploadDto,
  ): Promise<void> {
    const row = await this.media.findOwnedById(mediaId, userId);
    if (!row || row.upload_status !== 'pending') {
      throw new NotFoundException('Media not found');
    }
    const declaredSize = Number.parseInt(row.size, 10);
    if (row.s3_upload_id) {
      const parts = dto.parts;
      if (!parts || parts.length === 0) {
        throw new BadRequestException('Multipart completion requires parts');
      }
      const seen = new Set<number>();
      for (const p of parts) {
        if (seen.has(p.partNumber)) {
          throw new BadRequestException('Duplicate part number');
        }
        seen.add(p.partNumber);
      }
      try {
        await this.s3.completeMultipartUpload(
          row.path,
          row.s3_upload_id,
          parts,
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Multipart failed';
        throw new BadRequestException(message);
      }
      const head = await this.s3.headObject(row.path);
      if (head.contentLength !== declaredSize) {
        throw new BadRequestException(
          'Uploaded size does not match declared size',
        );
      }
      const mime = head.contentType ?? row.type;
      const ok = await this.media.markReady({
        mediaId,
        userId,
        size: head.contentLength,
        mimeType: mime,
      });
      if (!ok) {
        throw new BadRequestException('Upload already finalized');
      }
      return;
    }
    if (dto.parts && dto.parts.length > 0) {
      throw new BadRequestException(
        'Single-part upload must not include parts',
      );
    }
    let head: { contentLength: number; contentType: string | undefined };
    try {
      head = await this.s3.headObject(row.path);
    } catch {
      throw new BadRequestException('Object not found in storage');
    }
    if (head.contentLength !== declaredSize) {
      throw new BadRequestException(
        'Uploaded size does not match declared size',
      );
    }
    const mime = head.contentType ?? row.type;
    const ok = await this.media.markReady({
      mediaId,
      userId,
      size: head.contentLength,
      mimeType: mime,
    });
    if (!ok) {
      throw new BadRequestException('Upload already finalized');
    }
  }

  async abortUpload(userId: string, mediaId: string): Promise<void> {
    const row = await this.media.findOwnedById(mediaId, userId);
    if (!row || row.upload_status !== 'pending') {
      throw new NotFoundException('Media not found');
    }
    if (row.s3_upload_id) {
      try {
        await this.s3.abortMultipartUpload(row.path, row.s3_upload_id);
      } catch {
        // Best-effort abort; still mark DB so the client can retry flow.
      }
    }
    const ok = await this.media.markAborted(mediaId, userId);
    if (!ok) {
      throw new NotFoundException('Media not found');
    }
  }

  /**
   * Returns media IDs owned by the user that are ready to attach to a post.
   */
  async filterReadyMediaIdsForUser(
    userId: string,
    mediaIds: readonly string[],
  ): Promise<string[]> {
    return this.media.findReadyMediaIdsForUser(userId, mediaIds);
  }
}
