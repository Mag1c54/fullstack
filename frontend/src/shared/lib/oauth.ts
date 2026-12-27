export const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  access_denied: 'Authorization was cancelled or denied.',
  invalid_state: 'The OAuth session is invalid or expired. Please try again.',
  missing_params: 'The OAuth provider response is incomplete. Please try again.',
  provider_error: 'Could not complete sign-in with the OAuth provider.',
  account_disabled: 'This account is disabled.',
  account_exists_link_required:
    'An account with this email already exists. Sign in and link the provider from your profile.',
  oauth_already_linked: 'This provider is already linked to your account.',
}

export function describeOAuthError(code: string | null | undefined): string | null {
  if (!code) return null
  return OAUTH_ERROR_MESSAGES[code] ?? code
}
