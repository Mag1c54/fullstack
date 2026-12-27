# SMS delivery

Use when changing SMS templates, campaigns, provider adapters or opt-outs in
`notification-service`.

- Provider adapter `SmsProvider { send }`; `smsru` in production when configured,
  `mock` in dev/test (deterministic provider id, no network).
- Store templates/campaigns/messages/opt-outs in `notification_db`.
- Normalize phones to E.164 with `libphonenumber-js`; reject invalid numbers;
  deduplicate recipients; skip opt-outs/suppressions.
- BullMQ `sms` queue rate-limited per second; deterministic job ids prevent
  duplicate sends; retries via BullMQ; statuses updated in DB.
- Marketing campaigns require opt-out instruction; STOP webhook adds opt-out.
- Internal transactional API `POST /api/internal/sms/send` protected by
  `x-internal-token`; used by OTP.
- Tests: phone normalization, segmentation, campaign dedupe/opt-out, mock send.
