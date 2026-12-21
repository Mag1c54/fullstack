import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import { PasswordService } from '@app/common/common/security/password.service.js';
import {
  LOGIN_RATE_LIMIT_MAX,
  LOGIN_RATE_LIMIT_WINDOW_SECONDS,
  PASSWORD_RESET_PREFIX,
  PASSWORD_RESET_TTL_SECONDS,
  RATE_LIMIT_LOGIN_PREFIX,
  REFRESH_TOKEN_PREFIX,
} from '@app/common/redis/redis.constants.js';
import { RedisService } from '@app/common/redis/redis.service.js';
import type { User } from '../users/user.entity.js';
import { UserRole } from '../users/user-role.enum.js';
import { UsersService } from '../users/users.service.js';
import type { AuthResponseDto } from './dto/auth-response.dto.js';
import type { LoginDto } from './dto/login.dto.js';
import type { RegisterDto } from './dto/register.dto.js';
import type { JwtPayload } from './interfaces/jwt-payload.interface.js';

interface RefreshTokenRecord {
  tokenHash: string;
  issuedAt: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger('Auth');

  constructor(
    private readonly usersService: UsersService,
    private readonly passwordService: PasswordService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
    private readonly redisService: RedisService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    const user = await this.usersService.create({
      name: dto.name,
      email: dto.email,
      password: dto.password,
      role: UserRole.USER,
    });

    this.logger.log(JSON.stringify({ event: 'auth.registered', userId: user.id }));
    return this.issueTokens(user);
  }

  async login(dto: LoginDto, ip: string): Promise<AuthResponseDto> {
    await this.assertLoginRateLimit(ip);

    const user = await this.usersService.findByEmailWithPassword(dto.email);
    if (!user) {
      await this.auditService.log({
        action: 'auth.login.failed',
        metadata: { email: dto.email, reason: 'unknown_user' },
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordMatches = await this.passwordService.verify(dto.password, user.passwordHash);
    if (!passwordMatches) {
      await this.auditService.log({
        action: 'auth.login.failed',
        actorId: user.id,
        metadata: { email: dto.email, reason: 'invalid_password' },
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.isActive) {
      await this.auditService.log({
        action: 'auth.login.failed',
        actorId: user.id,
        metadata: { email: dto.email, reason: 'inactive_user' },
      });
      throw new UnauthorizedException('This account is disabled');
    }

    this.logger.log(JSON.stringify({ event: 'auth.login', userId: user.id, role: user.role }));
    return this.issueTokens(this.toSafeUser(user));
  }

  async refresh(refreshToken: string): Promise<AuthResponseDto> {
    // The token is stored raw as the Redis key part via a hash, never logged.
    const tokenHash = this.hashToken(refreshToken);
    let userId: number;

    try {
      const payload = await this.jwtService.verifyAsync<{ sub: string; type?: string }>(refreshToken);
      userId = Number(payload.sub);
      if (payload.type !== 'refresh' || !Number.isInteger(userId) || userId <= 0) {
        throw new Error('invalid refresh payload');
      }
    } catch {
      throw new UnauthorizedException('The refresh token is invalid or has expired');
    }

    const record = await this.redisService.get<RefreshTokenRecord>(`${REFRESH_TOKEN_PREFIX}${userId}`);
    if (!record || !this.safeEqual(record.tokenHash, tokenHash)) {
      throw new UnauthorizedException('The refresh token is not active');
    }

    const user = await this.usersService.findById(userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedException('The user no longer has access');
    }

    this.logger.log(JSON.stringify({ event: 'auth.refresh_token.used', userId }));
    return this.issueTokens(user);
  }

  async logout(userId: number): Promise<{ success: true }> {
    const deleted = await this.redisService.del(`${REFRESH_TOKEN_PREFIX}${userId}`);
    this.logger.log(JSON.stringify({ event: 'refresh.token.revoked', userId, deleted }));
    await this.auditService.log({
      action: 'auth.logout',
      actorId: userId,
      entityType: 'user',
      entityId: userId,
    });
    return { success: true };
  }

  /**
   * Generates a short-lived code and stores it in Redis. In production a mailer
   * would send the code; for this educational project it is returned in the
   * response but never logged.
   */
  async forgotPassword(email: string): Promise<{ message: string; devCode?: string }> {
    const user = await this.usersService.findByEmail(email);
    const genericResponse = {
      message: 'If the account exists, a reset code has been generated.',
    };

    if (!user) {
      this.logger.warn(JSON.stringify({ event: 'auth.password_reset.requested_unknown_email' }));
      return genericResponse;
    }

    const code = String(randomInt(100000, 999999));
    await this.redisService.set(
      `${PASSWORD_RESET_PREFIX}${user.id}`,
      { code },
      PASSWORD_RESET_TTL_SECONDS,
    );
    this.logger.log(JSON.stringify({ event: 'auth.password_reset.created', userId: user.id }));

    const nodeEnv = this.configService.get<string>('app.nodeEnv') ?? 'development';
    return nodeEnv === 'production'
      ? genericResponse
      : { ...genericResponse, devCode: code };
  }

  async resetPassword(dto: { email: string; code: string; newPassword: string }): Promise<{ success: true }> {
    const user = await this.usersService.findByEmail(dto.email);
    if (!user) {
      throw new BadRequestException('Invalid or expired reset code');
    }

    const key = `${PASSWORD_RESET_PREFIX}${user.id}`;
    const record = await this.redisService.get<{ code: string }>(key);
    if (!record?.code || !this.safeEqual(record.code, dto.code)) {
      throw new BadRequestException('Invalid or expired reset code');
    }

    await this.usersService.update(user.id, { password: dto.newPassword });
    await this.redisService.del(key);
    await this.redisService.del(`${REFRESH_TOKEN_PREFIX}${user.id}`);

    this.logger.log(JSON.stringify({ event: 'auth.password_reset.used', userId: user.id }));
    await this.auditService.log({
      action: 'auth.password_reset.completed',
      actorId: user.id,
      entityType: 'user',
      entityId: user.id,
    });

    return { success: true };
  }

  async getProfile(userId: number): Promise<User> {
    return this.usersService.findByIdOrFail(userId);
  }

  private async assertLoginRateLimit(ip: string): Promise<void> {
    const key = `${RATE_LIMIT_LOGIN_PREFIX}${ip}`;
    const count = await this.redisService.incr(key);
    if (count === 1) {
      await this.redisService.expire(key, LOGIN_RATE_LIMIT_WINDOW_SECONDS);
    }

    if (count > LOGIN_RATE_LIMIT_MAX) {
      this.logger.warn(JSON.stringify({ event: 'rate_limit.exceeded', scope: 'login', ip }));
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          error: 'Too Many Requests',
          message: 'Too many login attempts. Please try again later.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async issueTokens(user: User): Promise<AuthResponseDto> {
    const accessPayload: JwtPayload = {
      sub: String(user.id),
      email: user.email,
      name: user.name,
      role: user.role,
    };

    const expiresIn = this.configService.getOrThrow<number>('jwt.expiresInSeconds');
    const refreshExpiresIn = this.configService.getOrThrow<number>('jwt.refreshExpiresInSeconds');

    const accessToken = await this.jwtService.signAsync(accessPayload, { expiresIn });
    const refreshToken = await this.jwtService.signAsync(
      { sub: String(user.id), type: 'refresh', jti: randomBytes(16).toString('hex') },
      { expiresIn: refreshExpiresIn },
    );

    const record: RefreshTokenRecord = {
      tokenHash: this.hashToken(refreshToken),
      issuedAt: new Date().toISOString(),
    };
    await this.redisService.set(
      `${REFRESH_TOKEN_PREFIX}${user.id}`,
      record,
      refreshExpiresIn,
    );
    this.logger.log(JSON.stringify({ event: 'refresh.token.created', userId: user.id }));

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn,
      refreshExpiresIn,
      user,
    };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private safeEqual(a: string, b: string): boolean {
    const left = Buffer.from(a);
    const right = Buffer.from(b);
    if (left.length !== right.length) return false;
    return timingSafeEqual(left, right);
  }

  private toSafeUser(user: User): User {
    const { passwordHash: _passwordHash, ...safeUser } = user;
    return safeUser as User;
  }
}



