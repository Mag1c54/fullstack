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
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface.js';
import type { RequestWithContext } from '../common/interfaces/request-with-context.interface.js';
import { User } from '../users/user.entity.js';
import { AuthService } from './auth.service.js';
import { AuthResponseDto } from './dto/auth-response.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';

@ApiTags('Authentication')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly auditService: AuditService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('register')
  @ApiOperation({ summary: 'Register a new user and issue a JWT access token' })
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
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @Post('login')
  @ApiOperation({ summary: 'Sign in with email and password' })
  @ApiOkResponse({ type: AuthResponseDto })
  async login(
    @Body() dto: LoginDto,
    @Req() request: RequestWithContext,
  ): Promise<AuthResponseDto> {
    const result = await this.authService.login(dto);
    await this.auditService.log({
      action: 'auth.login',
      actorId: result.user.id,
      entityType: 'user',
      entityId: result.user.id,
      requestId: request.requestId,
    });

    return result;
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the authenticated user from the bearer token' })
  @ApiOkResponse({ type: User })
  async me(@CurrentUser() user: AuthenticatedUser) {
    return { data: await this.authService.getProfile(user.id) };
  }
}
