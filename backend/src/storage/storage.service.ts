import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
} from '@aws-sdk/client-s3';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

export interface UploadedFileLike {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
  size: number;
}

export interface UploadResult {
  key: string;
  url: string;
  bucket: string;
  size: number;
  contentType: string;
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger('Storage');
  private readonly client: S3Client | null;
  private readonly bucket: string;
  private readonly publicBaseUrl?: string;

  constructor(private readonly configService: ConfigService) {
    const endpoint = this.configService.get<string>('s3.endpoint');
    const accessKeyId = this.configService.get<string>('s3.accessKeyId');
    const secretAccessKey = this.configService.get<string>('s3.secretAccessKey');
    this.bucket = this.configService.get<string>('s3.bucket') ?? '';
    this.publicBaseUrl = this.configService.get<string>('s3.publicBaseUrl') || undefined;

    if (endpoint && accessKeyId && secretAccessKey && this.bucket) {
      this.client = new S3Client({
        region: this.configService.get<string>('s3.region') ?? 'us-east-1',
        endpoint,
        forcePathStyle: this.configService.get<boolean>('s3.forcePathStyle') ?? true,
        credentials: { accessKeyId, secretAccessKey },
      });
    } else {
      // No hard failure at boot: app can run without S3, but upload/delete will explain what's missing.
      this.client = null;
      this.logger.warn('S3 is not configured. Set S3_ENDPOINT/BUCKET/ACCESS_KEY/SECRET_KEY to enable uploads.');
    }
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  async checkHealth(): Promise<'up' | 'down' | 'not_configured'> {
    if (!this.client || !this.bucket) {
      return 'not_configured';
    }

    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      return 'up';
    } catch (error) {
      this.logger.warn(
        `S3 health check failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return 'down';
    }
  }

  async upload(file: UploadedFileLike, folder = 'uploads'): Promise<UploadResult> {
    const client = this.requireClient();

    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeFolder = folder.replace(/[^a-zA-Z0-9/_-]/g, '').replace(/^\/+|\/+$/g, '') || 'uploads';
    const key = `${safeFolder}/${randomUUID()}${ext}`;

    await client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype || 'application/octet-stream',
        ContentLength: file.size,
        // Objects stay private by default. Public access can be configured via
        // bucket policy/CDN or later with presigned URLs.
      }),
    );

    this.logger.log(JSON.stringify({ event: 'storage.uploaded', key, bucket: this.bucket, size: file.size }));

    return {
      key,
      url: this.getUrl(key),
      bucket: this.bucket,
      size: file.size,
      contentType: file.mimetype || 'application/octet-stream',
    };
  }

  async delete(key: string): Promise<void> {
    const client = this.requireClient();
    if (!key) {
      return;
    }

    await client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    this.logger.log(JSON.stringify({ event: 'storage.deleted', key, bucket: this.bucket }));
  }

  getUrl(key: string): string {
    if (!key) return '';
    if (this.publicBaseUrl) {
      return `${this.publicBaseUrl.replace(/\/+$/, '')}/${key.replace(/^\/+/, '')}`;
    }

    const endpoint = (this.configService.get<string>('s3.endpoint') ?? '').replace(/\/+$/, '');
    if (!endpoint) return key;

    // Path-style URL works with most S3-compatible providers.
    // Example: https://s3.example.com/<bucket>/<key>
    return `${endpoint}/${this.bucket}/${key.replace(/^\/+/, '')}`;
  }

  private requireClient(): S3Client {
    if (!this.client || !this.bucket) {
      throw new ServiceUnavailableException(
        'S3 storage is not configured. Please set S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY and S3_SECRET_KEY.',
      );
    }
    return this.client;
  }
}
