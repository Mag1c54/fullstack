import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as oauth from 'openid-client';
import type { OAuthProfile, OAuthProvider } from './oauth.constants.js';

interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

const GOOGLE_ISSUER = new URL('https://accounts.google.com');
const YANDEX_AUTHORIZE_URL = 'https://oauth.yandex.ru/authorize';
const YANDEX_TOKEN_URL = 'https://oauth.yandex.ru/token';
const YANDEX_USERINFO_URL = 'https://login.yandex.ru/info?format=json';

@Injectable()
export class OAuthProviderService {
  private googleConfiguration: Promise<oauth.Configuration> | null = null;

  constructor(private readonly configService: ConfigService) {}

  isEnabled(provider: OAuthProvider): boolean {
    return (
      this.configService.get<boolean>(`oauth.${provider}.enabled`) ?? false
    );
  }

  private requireEnabled(provider: OAuthProvider): void {
    if (!this.isEnabled(provider)) {
      throw new BadRequestException(
        `OAuth provider ${provider} is not configured`,
      );
    }
  }

  private google(): GoogleConfig {
    return {
      clientId: this.configService.getOrThrow<string>('oauth.google.clientId'),
      clientSecret: this.configService.getOrThrow<string>(
        'oauth.google.clientSecret',
      ),
      redirectUri: this.configService.getOrThrow<string>(
        'oauth.google.redirectUri',
      ),
    };
  }

  private getGoogleConfiguration(): Promise<oauth.Configuration> {
    if (!this.googleConfiguration) {
      const { clientId, clientSecret } = this.google();
      this.googleConfiguration = oauth.discovery(
        GOOGLE_ISSUER,
        clientId,
        clientSecret,
      );
    }
    return this.googleConfiguration;
  }

  async buildAuthorizationUrl(
    provider: OAuthProvider,
    params: { state: string; codeVerifier?: string; nonce?: string },
  ): Promise<string> {
    this.requireEnabled(provider);
    if (provider === 'google') {
      const config = await this.getGoogleConfiguration();
      const { redirectUri } = this.google();
      const url = oauth.buildAuthorizationUrl(config, {
        redirect_uri: redirectUri,
        scope: 'openid email profile',
        state: params.state,
        ...(params.nonce ? { nonce: params.nonce } : {}),
        ...(params.codeVerifier
          ? {
              code_challenge: await oauth.calculatePKCECodeChallenge(
                params.codeVerifier,
              ),
              code_challenge_method: 'S256',
            }
          : {}),
      });
      return url.toString();
    }

    const clientId = this.configService.getOrThrow<string>(
      'oauth.yandex.clientId',
    );
    const redirectUri = this.configService.getOrThrow<string>(
      'oauth.yandex.redirectUri',
    );
    const url = new URL(YANDEX_AUTHORIZE_URL);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('state', params.state);
    return url.toString();
  }

  async exchangeCode(
    provider: OAuthProvider,
    params: {
      code: string;
      callbackUrl: string;
      codeVerifier?: string;
      nonce?: string;
    },
  ): Promise<OAuthProfile> {
    this.requireEnabled(provider);
    if (provider === 'google') {
      const config = await this.getGoogleConfiguration();
      const tokens = await oauth.authorizationCodeGrant(
        config,
        new URL(params.callbackUrl),
        {
          ...(params.codeVerifier
            ? { pkceCodeVerifier: params.codeVerifier }
            : {}),
          ...(params.nonce ? { expectedNonce: params.nonce } : {}),
          idTokenExpected: true,
        },
      );
      const claims = tokens.claims();
      if (!claims?.sub) {
        throw new BadRequestException(
          'Google did not return an account subject',
        );
      }
      const userInfo = await oauth.fetchUserInfo(
        config,
        tokens.access_token,
        claims.sub,
      );
      const claimEmail =
        typeof claims.email === 'string' ? claims.email.toLowerCase() : null;
      const userInfoEmail =
        typeof userInfo.email === 'string'
          ? userInfo.email.toLowerCase()
          : null;
      const email = userInfoEmail ?? claimEmail;
      const emailVerified =
        userInfo.email_verified === true ||
        (claimEmail !== null &&
          claimEmail === email &&
          (claims as { email_verified?: unknown }).email_verified === true);
      return {
        providerAccountId: claims.sub,
        email,
        emailVerified,
        name:
          (typeof userInfo.name === 'string' && userInfo.name.trim()) ||
          (typeof claims.name === 'string' && claims.name.trim()) ||
          (typeof userInfo.email === 'string'
            ? userInfo.email.split('@')[0]
            : '') ||
          'Пользователь',
      };
    }

    return this.exchangeYandexCode(params.code);
  }

  private async exchangeYandexCode(code: string): Promise<OAuthProfile> {
    const clientId = this.configService.getOrThrow<string>(
      'oauth.yandex.clientId',
    );
    const clientSecret = this.configService.getOrThrow<string>(
      'oauth.yandex.clientSecret',
    );
    const redirectUri = this.configService.getOrThrow<string>(
      'oauth.yandex.redirectUri',
    );

    const tokenResponse = await fetch(YANDEX_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!tokenResponse.ok) {
      throw new BadRequestException('Yandex rejected the authorization code');
    }
    const tokenPayload = (await tokenResponse.json()) as {
      access_token?: string;
    };
    if (!tokenPayload.access_token) {
      throw new BadRequestException('Yandex did not return an access token');
    }

    const infoResponse = await fetch(YANDEX_USERINFO_URL, {
      headers: { Authorization: `OAuth ${tokenPayload.access_token}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!infoResponse.ok) {
      throw new BadRequestException('Failed to load Yandex profile');
    }
    const info = (await infoResponse.json()) as {
      id?: string | number;
      default_email?: string;
      emails?: string[];
      real_name?: string;
      display_name?: string;
      login?: string;
    };
    if (info.id === undefined || info.id === null) {
      throw new BadRequestException('Yandex profile has no id');
    }
    const email = info.default_email ?? info.emails?.[0] ?? null;
    return {
      providerAccountId: String(info.id),
      email: email ? email.toLowerCase() : null,
      // Yandex userinfo does not expose a verified-email flag, so never
      // auto-link an existing local account by email from this provider.
      emailVerified: false,
      name:
        info.real_name?.trim() ||
        info.display_name?.trim() ||
        info.login?.trim() ||
        'Пользователь',
    };
  }
}
