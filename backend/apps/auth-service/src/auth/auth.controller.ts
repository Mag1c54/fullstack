import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '@app/common/common/decorators/current-user.decorator.js';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import type { AuthenticatedUser } from '@app/common/common/interfaces/authenticated-user.interface.js';
import type { RequestWithContext } from '@app/common/common/interfaces/request-with-context.interface.js';
import { User } from '../users/user.entity.js';
import { AuthService, type MfaChallengeResponse } from './auth.service.js';
import { AuthResponseDto } from './dto/auth-response.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';

@ApiTags('Authentication')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly auditService: AuditService,
  ) {}

  @Public()
  @Post('register')
  @ApiOperation({
    summary: 'Register a new user and issue JWT access + refresh tokens',
  })
  @ApiCreatedResponse({ type: AuthResponseDto })
  async register(
    @Body() dto: RegisterDto,
    @Req() request: RequestWithContext,
  ): Promise<AuthResponseDto> {
    const result = await this.authService.register(dto);
    await this.auditService.log({
      action: 'auth.registered',
      actorId: result.user.id,
      entityType: 'user',
      entityId: result.user.id,
      requestId: request.requestId,
      metadata: { email: result.user.email },
    });

    return result;
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('login')
  @ApiOperation({
    summary:
      'Sign in with email and password (5 attempts/minute per IP via Redis)',
  })
  @ApiOkResponse({
    type: AuthResponseDto,
    description: 'Authenticated with access and refresh tokens',
  })
  @ApiTooManyRequestsResponse({
    description: 'Too many login attempts (5 per minute per IP)',
  })
  async login(
    @Body() dto: LoginDto,
    @Req() request: RequestWithContext,
  ): Promise<AuthResponseDto | MfaChallengeResponse> {
    const result = await this.authService.login(dto, this.clientIp(request));
    if (!('mfaRequired' in result)) {
      await this.auditService.log({
        action: 'auth.login',
        actorId: result.user.id,
        entityType: 'user',
        entityId: result.user.id,
        requestId: request.requestId,
      });
    }

    return result;
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  @ApiOperation({
    summary:
      'Issue a new access/refresh token pair using a stored refresh token',
  })
  @ApiOkResponse({ type: AuthResponseDto })
  async refresh(@Body() dto: RefreshTokenDto): Promise<AuthResponseDto> {
    return this.authService.refresh(dto.refreshToken);
  }

  @HttpCode(HttpStatus.OK)
  @Post('logout')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Revoke the current user refresh token stored in Redis',
  })
  @ApiOkResponse({ description: 'Refresh token revoked' })
  async logout(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.logout(user.id);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('forgot-password')
  @ApiOperation({
    summary: 'Generate a temporary password reset code with TTL (10 minutes)',
  })
  @ApiOkResponse({
    description: 'Reset code created (returned in development/test only)',
  })
  @ApiTooManyRequestsResponse({
    description: 'Too many password reset attempts (10 per 15 minutes per IP)',
  })
  async forgotPassword(
    @Body() dto: ForgotPasswordDto,
    @Req() request: RequestWithContext,
  ) {
    return this.authService.forgotPassword(dto.email, this.clientIp(request));
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('reset-password')
  @ApiOperation({
    summary:
      'Reset password using the temporary code (max 5 failed attempts per code)',
  })
  @ApiOkResponse({ description: 'Password reset successfully' })
  @ApiTooManyRequestsResponse({
    description: 'Too many password reset attempts (10 per 15 minutes per IP)',
  })
  async resetPassword(
    @Body() dto: ResetPasswordDto,
    @Req() request: RequestWithContext,
  ) {
    return this.authService.resetPassword(dto, this.clientIp(request));
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the authenticated user from the bearer token' })
  @ApiOkResponse({ type: User })
  async me(@CurrentUser() user: AuthenticatedUser) {
    return { data: await this.authService.getProfile(user.id) };
  }

  private clientIp(request: RequestWithContext): string {
    return request.ip || request.socket?.remoteAddress || 'unknown';
  }
}
