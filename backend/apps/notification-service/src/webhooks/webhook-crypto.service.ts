import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

@Injectable()
export class WebhookCryptoService {
  constructor(private readonly configService: ConfigService) {}

  generateSecret(): string {
    return `whsec_${randomBytes(24).toString('hex')}`;
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.deriveKey(), iv);
    const encrypted = Buffer.concat([
      cipher.update(plain, 'utf8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    return `v1.${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
  }

  decrypt(payload: string): string {
    const [version, ivPart, tagPart, dataPart] = payload.split('.');
    if (version !== 'v1' || !ivPart || !tagPart || !dataPart) {
      throw new Error('Invalid encrypted webhook secret');
    }
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.deriveKey(),
      Buffer.from(ivPart, 'base64'),
      { authTagLength: 16 },
    );
    decipher.setAuthTag(Buffer.from(tagPart, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(dataPart, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  }

  sign(secret: string, timestamp: string, rawBody: string): string {
    const digest = createHmac('sha256', secret)
      .update(`${timestamp}.${rawBody}`)
      .digest('hex');
    return `sha256=${digest}`;
  }

  verify(
    secret: string,
    timestamp: string,
    rawBody: string,
    signature: string | undefined,
  ): boolean {
    if (!signature) {
      return false;
    }
    const expected = this.sign(secret, timestamp, rawBody);
    const provided = signature.startsWith('sha256=')
      ? signature
      : `sha256=${signature.trim()}`;
    const left = Buffer.from(expected);
    const right = Buffer.from(provided);
    return left.length === right.length && timingSafeEqual(left, right);
  }

  verifyRaw(
    secret: string,
    rawBody: string,
    signature: string | undefined,
  ): boolean {
    if (!signature) {
      return false;
    }
    const digest = createHmac('sha256', secret).update(rawBody).digest('hex');
    const expected = `sha256=${digest}`;
    const provided = signature.startsWith('sha256=')
      ? signature
      : `sha256=${signature.trim()}`;
    const left = Buffer.from(expected);
    const right = Buffer.from(provided);
    return left.length === right.length && timingSafeEqual(left, right);
  }

  isTimestampValid(timestamp: string): boolean {
    const parsed = Number(timestamp);
    if (!Number.isFinite(parsed) || timestamp.trim() === '') {
      return false;
    }
    const seconds = parsed > 1e12 ? Math.floor(parsed / 1000) : parsed;
    const tolerance = this.configService.getOrThrow<number>(
      'webhooks.timestampToleranceSeconds',
    );
    const nowSeconds = Math.floor(Date.now() / 1000);
    return Math.abs(nowSeconds - seconds) <= tolerance;
  }

  private deriveKey(): Buffer {
    return createHash('sha256')
      .update(this.configService.getOrThrow<string>('webhooks.encryptionKey'))
      .digest();
  }
}
