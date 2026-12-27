export const OAUTH_STATE_PREFIX = 'oauth:state:';
export const OAUTH_CODE_PREFIX = 'oauth:code:';

export const OAUTH_PROVIDERS = ['google', 'yandex'] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

export interface OAuthProfile {
  providerAccountId: string;
  email: string | null;
  emailVerified: boolean;
  name: string;
}

export interface OAuthStateRecord {
  provider: OAuthProvider;
  codeVerifier?: string;
  nonce?: string;
  /** Set when the flow links a provider to an already authenticated user. */
  linkUserId?: number;
}
