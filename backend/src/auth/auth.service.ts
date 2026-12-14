import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuditService } from '../audit/audit.service.js';
import { PasswordService } from '../common/security/password.service.js';
import type { User } from '../users/user.entity.js';
import { UserRole } from '../users/user-role.enum.js';
import { UsersService } from '../users/users.service.js';
import type { AuthResponseDto } from './dto/auth-response.dto.js';
import type { LoginDto } from './dto/login.dto.js';
import type { RegisterDto } from './dto/register.dto.js';
import type { JwtPayload } from './interfaces/jwt-payload.interface.js';

@Injectable()
export class AuthService {
  private readonly logger = new Logger('Auth');

  constructor(
    private readonly usersService: UsersService,
    private readonly passwordService: PasswordService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    const user = await this.usersService.create({
      name: dto.name,
      email: dto.email,
      password: dto.password,
      role: UserRole.USER,
    });

    this.logger.log(JSON.stringify({ event: 'auth.registered', userId: user.id }));
    return this.issueToken(user);
  }

  async login(dto: LoginDto): Promise<AuthResponseDto> {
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
    return this.issueToken(this.toSafeUser(user));
  }

  async getProfile(userId: number): Promise<User> {
    return this.usersService.findByIdOrFail(userId);
  }

  private async issueToken(user: User): Promise<AuthResponseDto> {
    const payload: JwtPayload = {
      sub: String(user.id),
      email: user.email,
      role: user.role,
    };

    return {
      accessToken: await this.jwtService.signAsync(payload),
      tokenType: 'Bearer',
      expiresIn: this.configService.getOrThrow<number>('jwt.expiresInSeconds'),
      user,
    };
  }

  private toSafeUser(user: User): User {
    const { passwordHash: _passwordHash, ...safeUser } = user;
    return safeUser as User;
  }
}
