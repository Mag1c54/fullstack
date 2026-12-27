import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createHash,
  createHmac,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import { RedisService } from '@app/common/redis/redis.service.js';
import { NotificationClient } from './notification.client.js';
import {
  OTP_ATTEMPTS_PREFIX,
  OTP_CODE_PREFIX,
  OTP_COOLDOWN_PREFIX,
  OTP_LOCK_PREFIX,
  OTP_RATE_LIMIT_PREFIX,
  OTP_RATE_LIMIT_SUBJECT_PREFIX,
  type OtpChannel,
  type OtpPurpose,
} from './otp.constants.js';

export interface RequestOtpInput {
  channel: OtpChannel;
  purpose: OtpPurpose;
  subject: string;
  email?: string;
  phone?: string;
  name?: string;
  ip?: string;
}

@Injectable()
export class OtpService {
  private readonly logger = new Logger('Otp');

  constructor(
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly auditService: AuditService,
    private readonly notificationClient: NotificationClient,
  ) {}

  private config<T>(key: string): T {
    return this.configService.getOrThrow<T>(key);
  }

  async requestCode(
    input: RequestOtpInput,
  ): Promise<{ message: string; devCode?: string }> {
    const subjectHash = this.subjectHash(input.subject);
    const rateKey = `${OTP_RATE_LIMIT_PREFIX}${input.ip ?? 'unknown'}`;
    const subjectRateKey = `${OTP_RATE_LIMIT_SUBJECT_PREFIX}${subjectHash}`;
    await this.assertRateLimit(rateKey);
    await this.assertRateLimit(subjectRateKey);

    const cooldownKey = `${OTP_COOLDOWN_PREFIX}${input.purpose}:${subjectHash}`;
    const cooldownSeconds = this.config<number>('otp.resendCooldownSeconds');
    if (cooldownSeconds > 0) {
      const acquired = await this.redisService.setNx(
        cooldownKey,
        String(Date.now()),
        cooldownSeconds,
      );
      if (!acquired) {
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            error: 'Too Many Requests',
            message: 'Please wait before requesting another code',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    const length = this.config<number>('otp.length');
    const min = 10 ** (length - 1);
    const max = 10 ** length - 1;
    const code = String(randomInt(min, max));

    const codeKey = `${OTP_CODE_PREFIX}${input.purpose}:${subjectHash}`;
    const attemptsKey = `${OTP_ATTEMPTS_PREFIX}${input.purpose}:${subjectHash}`;
    const lockKey = `${OTP_LOCK_PREFIX}${input.purpose}:${subjectHash}`;
    await Promise.all([
      this.redisService.set(
        codeKey,
        this.hashCode(input.purpose, input.subject, code),
        this.config<number>('otp.ttlSeconds'),
      ),
      this.redisService.del(attemptsKey, lockKey),
    ]);

    try {
      await this.dispatch(input, code);
    } catch (error) {
      // Do not leave a valid code or cooldown behind when delivery failed.
      await this.redisService.del(codeKey, cooldownKey, attemptsKey, lockKey);
      this.logger.warn(
        JSON.stringify({
          event: 'auth.otp.delivery_failed',
          channel: input.channel,
          purpose: input.purpose,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      throw new ServiceUnavailableException(
        'Failed to send verification code. Please try again later.',
      );
    }
    await this.auditService.log({
      action: 'auth.otp.requested',
      metadata: {
        channel: input.channel,
        purpose: input.purpose,
        subjectHash: subjectHash.slice(0, 12),
      },
    });
    this.logger.log(
      JSON.stringify({
        event: 'auth.otp.created',
        channel: input.channel,
        purpose: input.purpose,
      }),
    );

    const nodeEnv =
      this.configService.get<string>('app.nodeEnv') ?? 'development';
    const exposeDevCode = nodeEnv === 'development' || nodeEnv === 'test';
    return exposeDevCode
      ? { message: 'Verification code sent.', devCode: code }
      : { message: 'Verification code sent.' };
  }

  async verifyCode(input: {
    purpose: OtpPurpose;
    subject: string;
    code: string;
  }): Promise<void> {
    const subjectHash = this.subjectHash(input.subject);
    const codeKey = `${OTP_CODE_PREFIX}${input.purpose}:${subjectHash}`;
    const attemptsKey = `${OTP_ATTEMPTS_PREFIX}${input.purpose}:${subjectHash}`;
    const lockKey = `${OTP_LOCK_PREFIX}${input.purpose}:${subjectHash}`;

    if (await this.redisService.get(lockKey)) {
      throw new BadRequestException('Too many attempts. Request a new code.');
    }
    const storedHash = await this.redisService.get<string>(codeKey);
    if (!storedHash) {
      throw new BadRequestException('Invalid or expired verification code');
    }

    const providedHash = this.hashCode(
      input.purpose,
      input.subject,
      input.code,
    );
    const left = Buffer.from(storedHash, 'hex');
    const right = Buffer.from(providedHash, 'hex');
    if (left.length !== right.length || !timingSafeEqual(left, right)) {
      const attempts = await this.redisService.incrementWithTtl(
        attemptsKey,
        this.config<number>('otp.ttlSeconds'),
      );
      const maxAttempts = this.config<number>('otp.maxAttempts');
      if (attempts >= maxAttempts) {
        await Promise.all([
          this.redisService.del(codeKey, attemptsKey),
          this.redisService.set(
            lockKey,
            '1',
            this.config<number>('otp.ttlSeconds'),
          ),
        ]);
      }
      await this.auditService.log({
        action: 'auth.otp.failed',
        metadata: {
          purpose: input.purpose,
          subjectHash: subjectHash.slice(0, 12),
          attempts,
        },
      });
      throw new BadRequestException('Invalid or expired verification code');
    }

    // Atomic consume: only one concurrent verification can succeed and a
    // concurrently re-issued code is never deleted by an old verification.
    const consumed = await this.redisService.consumeIfEquals(
      codeKey,
      storedHash,
    );
    if (!consumed) {
      throw new BadRequestException('Invalid or expired verification code');
    }
    await this.redisService.del(attemptsKey, lockKey);
    await this.auditService.log({
      action: 'auth.otp.verified',
      metadata: {
        purpose: input.purpose,
        subjectHash: subjectHash.slice(0, 12),
      },
    });
  }

  private async dispatch(input: RequestOtpInput, code: string): Promise<void> {
    const ttlMinutes = Math.round(this.config<number>('otp.ttlSeconds') / 60);
    const dedupeKey = `otp:${input.purpose}:${this.subjectHash(input.subject)}:${code}`;
    if (input.channel === 'email' && input.email) {
      await this.notificationClient.sendEmail({
        to: input.email,
        subject: 'Код подтверждения',
        text: `Ваш код подтверждения: ${code}. Действует ${ttlMinutes} мин.`,
        html: `<p>Ваш код подтверждения: <strong>${code}</strong></p><p>Код действует ${ttlMinutes} мин. Никому его не сообщайте.</p>`,
        dedupeKey,
      });
    } else if (input.channel === 'sms' && input.phone) {
      await this.notificationClient.sendSms({
        phone: input.phone,
        text: `Код подтверждения: ${code}. Действует ${ttlMinutes} мин.`,
        dedupeKey,
      });
    }
  }

  private async assertRateLimit(key: string): Promise<void> {
    const count = await this.redisService.incrementWithTtl(
      key,
      this.config<number>('otp.rateLimitWindowSeconds'),
    );
    if (count > this.config<number>('otp.rateLimitMax')) {
      this.logger.warn(JSON.stringify({ event: 'otp.rate_limit.exceeded' }));
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          error: 'Too Many Requests',
          message:
            'Too many verification code requests. Please try again later.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private hashCode(purpose: string, subject: string, code: string): string {
    const secret = this.config<string>('otp.hmacSecret');
    return createHmac('sha256', secret)
      .update(`${purpose}:${subject.trim().toLowerCase()}:${code}`)
      .digest('hex');
  }

  private subjectHash(subject: string): string {
    return createHash('sha256')
      .update(subject.trim().toLowerCase())
      .digest('hex');
  }
}
