# Email delivery

Use when changing email sending, templates, campaigns, suppressions or unread
email delivery in `notification-service`.

- Transport: `@nestjs/mail` `SmtpTransport` when `MAIL_TRANSPORT=smtp` (Mailpit
  locally: `localhost:1025`), otherwise `LogMailTransport` in dev/test. Never
  require real SMTP credentials for tests.
- Queue: BullMQ `email`; job ids are deterministic (`email:campaignId:recipientHash`
  or `email:transactional:hash`) so retries/duplicate sends are idempotent.
- Templates and campaigns live in `notification_db` (`email_*` entities).
  Template rendering escapes interpolated values; no raw user HTML.
- Suppression list blocks sends for `unsubscribed|hard_bounce|complaint`.
  Public unsubscribe uses signed HMAC token with expiry and is idempotent.
- Provider webhook: public endpoint, raw-body signature check, idempotent by
  provider event id.
- Internal transactional API: `POST /api/internal/email/send` protected by
  `x-internal-token`.
- Secrets only in `backend/.env`/`.env.example`; update config + validation.
- Tests: template token, unsubscribe token, suppression, queue idempotency.
