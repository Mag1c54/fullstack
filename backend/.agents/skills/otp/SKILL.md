# OTP and TOTP MFA

Use when changing one-time codes or 2FA in `auth-service`.

- Codes: `crypto.randomInt`, stored in Redis only as HMAC-SHA-256 hash with
  pepper; keys `otp:<purpose>:<subjectHash>`, attempts and rate-limit prefixes.
- TTL, max attempts (5), resend cooldown and IP/subject rate limits are config
  driven. Comparison uses constant-time helper; code is consumed once.
- Delivery goes through `notification-service` internal email/SMS API with
  `x-internal-token`. `devCode` is returned only in development/test.
- TOTP uses `otplib`; secret encrypted at rest (`UserMfa` entity), backup codes
  hashed and one-time. Login with MFA returns a short-lived single-use challenge
  token stored in Redis; `/auth/mfa/verify` exchanges it for tokens.
- Audit `auth.otp.*` / `auth.mfa.*` mutations; never log codes/secrets.
- Env: `OTP_TTL_SECONDS`, `OTP_MAX_ATTEMPTS`, `OTP_HMAC_SECRET`,
  `MFA_CHALLENGE_TTL_SECONDS`, `MFA_TOTP_ISSUER`.
- Tests with fake/real Redis: expiry, attempts lock, one-time use, cooldown,
  TOTP setup/enable/login, challenge replay rejected.
