import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '@app/common/common/decorators/current-user.decorator.js';
import { Public } from '@app/common/common/decorators/public.decorator.js';
import type { AuthenticatedUser } from '@app/common/common/interfaces/authenticated-user.interface.js';
import { timingSafeStringEqual } from '@app/common/common/security/constant-time.js';
import {
  AuthService,
  type MfaChallengeResponse,
} from '../auth/auth.service.js';
import type { AuthResponseDto } from '../auth/dto/auth-response.dto.js';
import { MfaService } from '../otp/mfa.service.js';
import { ExchangeOAuthCodeDto } from './dto/oauth.dto.js';
import { OAuthService } from './oauth.service.js';

const OAUTH_STATE_COOKIE = 'oauth_state';
const OAUTH_COOKIE_PATH = '/api/v1/auth/oauth';

function readCookie(
  header: string | undefined,
  name: string,
): string | undefined {
  if (!header) {
    return undefined;
  }
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) {
      continue;
    }
    if (part.slice(0, separator).trim() === name) {
      try {
        return decodeURIComponent(part.slice(separator + 1).trim());
      } catch {
        return part.slice(separator + 1).trim();
      }
    }
  }
  return undefined;
}

@ApiTags('OAuth')
@Controller({ path: 'auth/oauth', version: '1' })
export class OAuthController {
  constructor(
    private readonly oauthService: OAuthService,
    private readonly authService: AuthService,
    private readonly mfaService: MfaService,
    private readonly configService: ConfigService,
  ) {}

  private setStateCookie(response: Response, authorizationUrl: string): void {
    const state = new URL(authorizationUrl).searchParams.get('state');
    if (!state) {
      return;
    }
    const ttlSeconds = this.configService.getOrThrow<number>(
      'oauth.stateTtlSeconds',
    );
    const nodeEnv =
      this.configService.get<string>('app.nodeEnv') ?? 'development';
    response.cookie(OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: nodeEnv === 'production',
      path: OAUTH_COOKIE_PATH,
      maxAge: ttlSeconds * 1000,
    });
  }

  private clearStateCookie(response: Response): void {
    response.clearCookie(OAUTH_STATE_COOKIE, { path: OAUTH_COOKIE_PATH });
  }

  @Public()
  @Get('providers')
  @ApiOperation({ summary: 'List configured OAuth providers' })
  providers() {
    return { data: this.oauthService.listProviders() };
  }

  @Get('accounts')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List linked OAuth accounts for the current user' })
  async accounts(@CurrentUser() user: AuthenticatedUser) {
    return { data: await this.oauthService.listAccounts(user.id) };
  }

  @Delete('accounts/:provider')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Unlink an OAuth provider from the current user' })
  async unlink(
    @CurrentUser() user: AuthenticatedUser,
    @Param('provider') provider: string,
  ) {
    return { data: await this.oauthService.unlink(user.id, provider) };
  }

  @Post(':provider/link')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Start linking an OAuth provider to the current user',
  })
  async link(
    @CurrentUser() user: AuthenticatedUser,
    @Param('provider') provider: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ data: { url: string } }> {
    const url = await this.oauthService.start(provider, user.id);
    this.setStateCookie(response, url);
    return { data: { url } };
  }

  @Public()
  @Post(':provider/exchange')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Exchange a one-time OAuth code for JWT tokens' })
  async exchange(
    @Param('provider') provider: string,
    @Body() dto: ExchangeOAuthCodeDto,
  ): Promise<AuthResponseDto | MfaChallengeResponse> {
    const user = await this.oauthService.exchange(provider, dto.code);
    if (await this.mfaService.isEnabled(user.id)) {
      const challengeToken = await this.mfaService.createChallenge(user.id);
      return { mfaRequired: true, challengeToken };
    }
    return this.authService.issueTokensForUser(user);
  }

  @Public()
  @Get(':provider/start')
  @ApiOperation({
    summary: 'Redirect to the OAuth provider authorization page',
  })
  async start(
    @Param('provider') provider: string,
    @Res() response: Response,
  ): Promise<void> {
    const url = await this.oauthService.start(provider);
    this.setStateCookie(response, url);
    response.redirect(HttpStatus.FOUND, url);
  }

  @Public()
  @Get(':provider/callback')
  @ApiOperation({ summary: 'OAuth provider callback' })
  async callback(
    @Param('provider') provider: string,
    @Query() query: Record<string, string>,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const cookieState = readCookie(request.headers.cookie, OAUTH_STATE_COOKIE);
    this.clearStateCookie(response);
    if (query.error) {
      const redirectUrl = await this.oauthService.handleCallback(
        provider,
        query,
      );
      response.redirect(HttpStatus.FOUND, redirectUrl);
      return;
    }
    if (
      !query.state ||
      !cookieState ||
      !timingSafeStringEqual(cookieState, query.state)
    ) {
      response.redirect(
        HttpStatus.FOUND,
        this.oauthService.invalidStateRedirect(),
      );
      return;
    }
    const redirectUrl = await this.oauthService.handleCallback(provider, query);
    response.redirect(HttpStatus.FOUND, redirectUrl);
  }
}
