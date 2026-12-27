import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface AudienceUser {
  id: number;
  email: string;
  name?: string;
  phone?: string | null;
}

@Injectable()
export class AuthAudienceClient {
  private readonly logger = new Logger('AuthAudienceClient');

  constructor(private readonly configService: ConfigService) {}

  async fetchAudience(filter: {
    roles?: string[];
    activeOnly?: boolean;
  }): Promise<AudienceUser[]> {
    const baseUrl = this.configService
      .getOrThrow<string>('services.authUrl')
      .replace(/\/+$/, '');
    const token = this.configService.getOrThrow<string>(
      'security.internalApiKey',
    );
    const params = new URLSearchParams();
    if (filter.roles?.length) {
      params.set('roles', filter.roles.join(','));
    }
    if (filter.activeOnly !== false) {
      params.set('activeOnly', 'true');
    }

    try {
      const response = await fetch(
        `${baseUrl}/api/internal/users/audience?${params.toString()}`,
        {
          headers: {
            'x-internal-token': token,
          },
          signal: AbortSignal.timeout(5000),
        },
      );
      if (!response.ok) {
        throw new Error(`auth-service responded with ${response.status}`);
      }
      const body = (await response.json()) as { data?: AudienceUser[] };
      return Array.isArray(body.data) ? body.data : [];
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: 'email.audience_fetch_failed',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      return [];
    }
  }
}
