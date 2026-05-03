import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class InitUploadResponseDto {
  @ApiProperty({ enum: ['single', 'multipart'] })
  strategy: 'single' | 'multipart';

  @ApiProperty({ format: 'uuid' })
  mediaId: string;

  @ApiProperty({
    description: 'S3 object key (same as stored in media_files.path)',
  })
  objectKey: string;

  @ApiPropertyOptional({
    description: 'Presigned PUT URL (strategy single only)',
  })
  uploadUrl?: string;

  @ApiPropertyOptional({ description: 'Presigned URL lifetime in seconds' })
  expiresInSeconds?: number;

  @ApiPropertyOptional({
    description: 'S3 multipart upload id (strategy multipart only)',
  })
  uploadId?: string;

  @ApiPropertyOptional({ description: 'Part size in bytes (multipart only)' })
  partSizeBytes?: number;

  @ApiPropertyOptional({
    description: 'Number of parts to upload (multipart only)',
  })
  partCount?: number;
}
