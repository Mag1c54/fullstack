import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createReadStream } from 'node:fs';
import { access, mkdir, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

@Injectable()
export class ReportStorageService {
  private readonly logger = new Logger('ReportStorage');
  private readonly client: S3Client | null;
  private readonly presignClient: S3Client | null;
  private readonly bucket: string;
  private readonly storageDir: string;
  private readonly presignTtlSeconds: number;

  constructor(private readonly configService: ConfigService) {
    const endpoint = this.configService.get<string>('s3.endpoint');
    const accessKeyId = this.configService.get<string>('s3.accessKeyId');
    const secretAccessKey =
      this.configService.get<string>('s3.secretAccessKey');
    const publicBaseUrl = this.configService
      .get<string>('s3.publicBaseUrl')
      ?.replace(/\/+$/, '');
    this.bucket = this.configService.get<string>('s3.bucket') ?? '';
    this.presignTtlSeconds =
      this.configService.get<number>('reports.presignTtlSeconds') ?? 900;
    const configuredDir =
      this.configService.get<string>('reports.storageDir') ?? 'storage/reports';
    this.storageDir = resolve(process.cwd(), configuredDir);

    if (endpoint && accessKeyId && secretAccessKey && this.bucket) {
      const region = this.configService.get<string>('s3.region') ?? 'us-east-1';
      const forcePathStyle =
        this.configService.get<boolean>('s3.forcePathStyle') ?? true;
      const credentials = { accessKeyId, secretAccessKey };
      this.client = new S3Client({
        region,
        endpoint,
        forcePathStyle,
        credentials,
      });
      // Presigned URLs must be signed for the browser-reachable endpoint.
      this.presignClient =
        publicBaseUrl && publicBaseUrl !== endpoint
          ? new S3Client({
              region,
              endpoint: publicBaseUrl,
              forcePathStyle,
              credentials,
            })
          : this.client;
    } else {
      this.client = null;
      this.presignClient = null;
      this.logger.warn(
        'S3 is not configured; report files will be stored locally under REPORT_STORAGE_DIR.',
      );
    }
  }

  isS3Enabled(): boolean {
    return this.client !== null;
  }

  getLocalStorageDir(): string {
    return this.storageDir;
  }

  async checkHealth(): Promise<'up' | 'down' | 'not_configured'> {
    if (!this.client) {
      try {
        await mkdir(this.storageDir, { recursive: true });
        await access(this.storageDir);
        return 'up';
      } catch {
        return 'down';
      }
    }
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      return 'up';
    } catch {
      try {
        await this.client.send(
          new ListObjectsV2Command({ Bucket: this.bucket, MaxKeys: 1 }),
        );
        return 'up';
      } catch {
        return 'down';
      }
    }
  }

  async putObject(
    key: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<void> {
    const safeKey = this.assertSafeKey(key);
    if (this.client) {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: safeKey,
          Body: buffer,
          ContentType: contentType,
          ContentLength: buffer.length,
        }),
      );
      return;
    }
    const filePath = this.resolveLocalPath(safeKey);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, buffer, { mode: 0o600 });
  }

  async getPresignedDownloadUrl(key: string): Promise<string | null> {
    if (!this.client || !this.presignClient) {
      return null;
    }
    const safeKey = this.assertSafeKey(key);
    return getSignedUrl(
      this.presignClient,
      new GetObjectCommand({ Bucket: this.bucket, Key: safeKey }),
      { expiresIn: this.presignTtlSeconds },
    );
  }

  async getLocalFile(
    key: string,
  ): Promise<{
    path: string;
    sizeBytes: number;
    stream: NodeJS.ReadableStream;
  } | null> {
    if (this.client) {
      return null;
    }
    const filePath = this.resolveLocalPath(this.assertSafeKey(key));
    try {
      const info = await stat(filePath);
      if (!info.isFile()) {
        return null;
      }
      return {
        path: filePath,
        sizeBytes: info.size,
        stream: createReadStream(filePath),
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  async deleteObject(key: string): Promise<void> {
    const safeKey = this.assertSafeKey(key);
    if (this.client) {
      try {
        await this.client.send(
          new DeleteObjectCommand({ Bucket: this.bucket, Key: safeKey }),
        );
      } catch (error) {
        if ((error as { Code?: string }).Code === 'NoSuchKey') {
          return;
        }
        throw error;
      }
      return;
    }
    const filePath = this.resolveLocalPath(safeKey);
    try {
      await unlink(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return;
      }
      throw error;
    }
  }

  private assertSafeKey(key: string): string {
    if (
      !key ||
      !/^[a-zA-Z0-9][a-zA-Z0-9/_.-]*$/.test(key) ||
      key.includes('..') ||
      key.includes('\\')
    ) {
      throw new Error('Unsafe report storage key');
    }
    return key;
  }

  private resolveLocalPath(key: string): string {
    const target = resolve(this.storageDir, key);
    const root = this.storageDir.endsWith(sep)
      ? this.storageDir
      : `${this.storageDir}${sep}`;
    if (!target.startsWith(root)) {
      throw new Error('Resolved report path escapes storage directory');
    }
    return target;
  }
}
