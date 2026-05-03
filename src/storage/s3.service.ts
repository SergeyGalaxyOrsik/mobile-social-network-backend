import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateBucketCommand,
  CreateMultipartUploadCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutBucketPolicyCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class S3Service implements OnModuleInit {
  private readonly logger = new Logger(S3Service.name);
  private client: S3Client;
  /** Used only for presigned PUT / UploadPart URLs so clients never see Docker-internal hostnames (e.g. minio:9000). */
  private presignClient: S3Client;
  private bucket: string;
  private publicBaseUrl: string;

  /**
   * Ensures public links use loopback IP instead of "localhost" (client-facing URLs).
   */
  private static normalizeLocalhostToLoopback(url: string): string {
    try {
      const parsed = new URL(url);
      if (parsed.hostname === 'localhost') {
        parsed.hostname = '127.0.0.1';
      }
      return parsed.href.replace(/\/$/, '');
    } catch {
      return url.replace(/\/$/, '');
    }
  }

  /**
   * Endpoint base for presigned upload URLs (must match what the mobile/web app can reach).
   * Optional explicit S3_PRESIGN_ENDPOINT; otherwise derived from S3_PUBLIC_BASE_URL origin.
   */
  private static resolvePresignEndpoint(config: ConfigService): string {
    const explicit = config.get<string>('S3_PRESIGN_ENDPOINT', '').trim();
    if (explicit.length > 0) {
      return S3Service.normalizeLocalhostToLoopback(
        explicit.replace(/\/$/, ''),
      );
    }
    const publicBase = config.get<string>(
      'S3_PUBLIC_BASE_URL',
      'http://127.0.0.1:9000/tomo-media',
    );
    try {
      const u = new URL(S3Service.normalizeLocalhostToLoopback(publicBase));
      return `${u.protocol}//${u.host}`;
    } catch {
      return 'http://127.0.0.1:9000';
    }
  }

  private static createS3Client(params: {
    region: string;
    endpoint: string;
    accessKeyId: string;
    secretAccessKey: string;
  }): S3Client {
    return new S3Client({
      region: params.region,
      endpoint: params.endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: params.accessKeyId,
        secretAccessKey: params.secretAccessKey,
      },
    });
  }

  constructor(private readonly config: ConfigService) {
    const endpoint = this.config.get<string>(
      'S3_ENDPOINT',
      'http://127.0.0.1:9000',
    );
    const region = this.config.get<string>('S3_REGION', 'us-east-1');
    const accessKeyId = this.config.get<string>('S3_ACCESS_KEY', '');
    const secretAccessKey = this.config.get<string>('S3_SECRET_KEY', '');
    this.bucket = this.config.get<string>('S3_BUCKET', 'tomo-media');
    this.publicBaseUrl = S3Service.normalizeLocalhostToLoopback(
      this.config.get<string>(
        'S3_PUBLIC_BASE_URL',
        'http://127.0.0.1:9000/tomo-media',
      ),
    );
    const creds = { accessKeyId, secretAccessKey };
    this.client = S3Service.createS3Client({
      region,
      endpoint,
      ...creds,
    });
    const presignEndpoint = S3Service.resolvePresignEndpoint(this.config);
    this.presignClient = S3Service.createS3Client({
      region,
      endpoint: presignEndpoint,
      ...creds,
    });
    if (presignEndpoint !== endpoint) {
      this.logger.log(
        `Presigned upload URLs use S3 endpoint ${presignEndpoint} (server SDK uses ${endpoint})`,
      );
    }
  }

  async onModuleInit(): Promise<void> {
    await this.ensureBucket();
    await this.ensurePublicReadPolicy();
  }

  /**
   * Allows unauthenticated GET on object keys so public URLs from {@link publicUrlForKey} work in browsers.
   */
  private async ensurePublicReadPolicy(): Promise<void> {
    const policy = {
      Version: '2012-10-17' as const,
      Statement: [
        {
          Effect: 'Allow' as const,
          Principal: { AWS: ['*'] },
          Action: ['s3:GetObject'],
          Resource: [`arn:aws:s3:::${this.bucket}/*`],
        },
      ],
    };
    await this.client.send(
      new PutBucketPolicyCommand({
        Bucket: this.bucket,
        Policy: JSON.stringify(policy),
      }),
    );
  }

  async ensureBucket(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      this.logger.log(`Creating S3 bucket: ${this.bucket}`);
      await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
    }
  }

  async putObject(
    key: string,
    body: Buffer,
    contentType: string,
  ): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  publicUrlForKey(key: string): string {
    return `${this.publicBaseUrl}/${key}`;
  }

  /**
   * Returns a presigned URL for a single-part PUT upload.
   */
  async getPresignedPutObjectUrl(
    key: string,
    contentType: string,
    expiresInSeconds: number,
  ): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
    });
    return getSignedUrl(this.presignClient, command, {
      expiresIn: expiresInSeconds,
    });
  }

  /**
   * Starts a multipart upload; returns the S3 upload id.
   */
  async createMultipartUpload(
    key: string,
    contentType: string,
  ): Promise<{ uploadId: string }> {
    const out = await this.client.send(
      new CreateMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: contentType,
      }),
    );
    const uploadId = out.UploadId;
    if (!uploadId) {
      throw new Error('CreateMultipartUpload returned no UploadId');
    }
    return { uploadId };
  }

  /**
   * Presigned URL for uploading one part (body = raw bytes of the part).
   */
  async getPresignedUploadPartUrl(
    key: string,
    uploadId: string,
    partNumber: number,
    expiresInSeconds: number,
  ): Promise<string> {
    const command = new UploadPartCommand({
      Bucket: this.bucket,
      Key: key,
      UploadId: uploadId,
      PartNumber: partNumber,
    });
    return getSignedUrl(this.presignClient, command, {
      expiresIn: expiresInSeconds,
    });
  }

  async completeMultipartUpload(
    key: string,
    uploadId: string,
    parts: ReadonlyArray<{ partNumber: number; etag: string }>,
  ): Promise<void> {
    const sorted = [...parts].sort((a, b) => a.partNumber - b.partNumber);
    await this.client.send(
      new CompleteMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: uploadId,
        MultipartUpload: {
          Parts: sorted.map((p) => ({
            ETag: p.etag,
            PartNumber: p.partNumber,
          })),
        },
      }),
    );
  }

  async abortMultipartUpload(key: string, uploadId: string): Promise<void> {
    await this.client.send(
      new AbortMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: uploadId,
      }),
    );
  }

  /**
   * Reads object metadata after upload (size and content type).
   */
  async headObject(
    key: string,
  ): Promise<{ contentLength: number; contentType: string | undefined }> {
    const out = await this.client.send(
      new HeadObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );
    return {
      contentLength: out.ContentLength ?? 0,
      contentType: out.ContentType,
    };
  }
}
