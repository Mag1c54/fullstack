# OAuth 2.0 (Google, Yandex)

Use when changing social login in `auth-service`.

- Google uses `openid-client` OIDC discovery with authorization code + PKCE S256
  and `state`/`nonce` validation. Yandex uses an OAuth2 adapter (authorize/token/
  userinfo endpoints) with `state`; secrets and tokens never appear in URLs/logs.
- Pending auth state is stored in Redis with TTL, single-use, consumed on
  callback. Callback exchanges provider profile for a one-time app code (Redis,
  short TTL), redirects to frontend `/oauth/callback?code=...`; frontend calls
  `POST /api/v1/auth/oauth/:provider/exchange`.
- `oauth_accounts` table in `auth_db`: unique `(provider, providerAccountId)`
  and `(userId, provider)`. Link existing active user only when provider email is
  verified; otherwise create user with unusable random password hash.
- Deactivated users are rejected. Unlink last login method returns `409`.
- Env: `OAUTH_GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI`,
  `OAUTH_YANDEX_CLIENT_ID/SECRET/REDIRECT_URI`, `FRONTEND_URL`.
  Providers without credentials are reported unavailable by `/providers`.
- Tests: state mismatch/replay, profile mapping, account link/create, inactive
  rejection, last-method unlink conflict, mock HTTP provider.
